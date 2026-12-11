"use client";

import axios from "axios";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BadgeCheck, CheckCircle2, Loader2, Plus } from "lucide-react";
import DetailDialog from "@/components/ui/DetailDialog";

const endpoint = `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/admin/dashboard/transactions`;
const inputClass = "mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-normal text-slate-800 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:bg-slate-50 disabled:text-slate-400";
const money = (amount: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(amount);
const message = (error: unknown) => axios.isAxiosError(error) ? error.response?.data?.message || "Unable to complete this request. Please try again." : "Unable to complete this request. Please try again.";
type Produce = { _id: string; title: string; price: number; minimumUnit: number; maximumUnit?: number; totalUnit: number; remainingUnit: number; tracks: { _id: string; name: string }[] };

export default function PaymentActions({ isSuperAdmin, onComplete }: { isSuperAdmin: boolean; onComplete: () => void }) {
  const [mode, setMode] = useState<"verify" | "manual" | null>(null);
  const [success, setSuccess] = useState("");
  return <>
    <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
      <button type="button" onClick={() => { setSuccess(""); setMode("verify"); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-primary/40 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"><BadgeCheck size={17} />Verify Paystack payment</button>
      {isSuperAdmin && <button type="button" onClick={() => { setSuccess(""); setMode("manual"); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"><Plus size={17} />Record manual payment</button>}
    </div>
    {success && <p role="status" className="basis-full rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}
    {mode && <PaymentForm mode={mode} onStatusChange={onComplete} onClose={() => setMode(null)} onComplete={text => { setSuccess(text); onComplete(); }} />}
  </>;
}

function PaymentForm({ mode, onClose, onComplete, onStatusChange }: { onStatusChange: () => void; mode: "verify" | "manual"; onClose: () => void; onComplete: (message: string) => void }) {
  const manual = mode === "manual";
  const [produces, setProduces] = useState<Produce[]>([]);
  const [loading, setLoading] = useState(manual);
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpEmail, setOtpEmail] = useState("");
  const [resendCooldown, setResendCooldown] = useState(false);
  const [result, setResult] = useState<{ message: string; transactionID: string; amount: number } | null>(null);
  const [form, setForm] = useState({ email: "", produceId: "", trackId: "", units: "", amount: "", reference: "", note: "" });
  const request = useRef<{ signature: string; key: string } | null>(null);
  const submitting = useRef(false);
  const produce = produces.find(item => item._id === form.produceId);
  const units = Number(form.units);
  const total = produce && Number.isSafeInteger(units) && units > 0 ? Math.round(produce.price * units * 100) / 100 : 0;
  const maximum = produce ? Math.min(produce.remainingUnit, produce.maximumUnit ?? produce.totalUnit) : 0;
  useEffect(() => {
    if (!manual) return;
    const controller = new AbortController();
    axios.get(`${endpoint}/manual-payment-options`, { withCredentials: true, signal: controller.signal })
      .then(response => setProduces(response.data.data))
      .catch(error => { if (!controller.signal.aborted) setLoadError(message(error)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [manual, revision]);
  useEffect(() => {
    if (!resendCooldown) return;
    const timer = setTimeout(() => setResendCooldown(false), 60_000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);
  const change = (key: keyof typeof form, value: string) => { setError(""); setForm(previous => ({ ...previous, [key]: value, ...(key === "produceId" ? { trackId: "", units: "", amount: "" } : {}) })); };
  const sendCode = async (payload: object) => {
    const response = await axios.post(`${endpoint}/manual-payment/otp`, { ...payload, idempotencyKey: request.current!.key }, { withCredentials: true });
    setOtpEmail(response.data.email); setOtpSent(true); setOtp(""); setResendCooldown(true);
  };
  const resend = async () => {
    if (submitting.current || resendCooldown || !request.current) return;
    submitting.current = true; setSaving(true); setError("");
    try { await sendCode(JSON.parse(request.current.signature)); }
    catch (reason) { setError(message(reason)); }
    finally { submitting.current = false; setSaving(false); }
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current) return;
    if (manual && (!produce || !Number.isSafeInteger(units) || units < produce.minimumUnit || units > maximum || Number(form.amount) !== total)) {
      setError("Check the selected produce, available units and amount received. The amount must equal the investment total."); return;
    }
    submitting.current = true; setSaving(true); setError("");
    const payload = manual ? { ...form, email: form.email.trim().toLowerCase(), reference: form.reference.trim(), note: form.note.trim(), units, amount: Number(form.amount) } : { reference: form.reference.trim() };
    const signature = JSON.stringify(payload);
    if (!request.current || request.current.signature !== signature) request.current = { signature, key: crypto.randomUUID() };
    try {
      if (manual && !otpSent) { await sendCode(payload); return; }
      const response = await axios.post(`${endpoint}/${manual ? "manual-payment" : "verify-paystack"}`, { ...payload, ...(manual ? { idempotencyKey: request.current.key, otp } : {}) }, { withCredentials: true });
      setResult({ message: response.data.message, ...response.data.data });
      onComplete(response.data.message);
    } catch (reason) {
      setError(message(reason));
      if (axios.isAxiosError(reason) && reason.response?.data?.statusSynced) onStatusChange();
    }
    finally { submitting.current = false; setSaving(false); }
  };
  return <DetailDialog title={manual ? "Record manual payment" : "Verify Paystack payment"} onClose={onClose} dismissible={!saving}>
    {result ? <div className="py-5 text-center"><CheckCircle2 size={44} className="mx-auto text-emerald-600" /><h3 className="mt-4 text-xl font-bold">{manual ? "Payment recorded" : "Payment verified"}</h3><p className="mt-2 text-sm text-slate-500">{result.message}</p><div className="mt-6 rounded-xl bg-slate-50 p-5"><p className="text-2xl font-semibold">{money(result.amount)}</p><p className="mt-2 break-all font-mono text-xs text-slate-500">{result.transactionID}</p></div><button type="button" onClick={onClose} className="mt-6 w-full rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white">Done</button></div> : <>
      <p className="mb-6 text-sm leading-6 text-slate-500">{manual ? "Record a payment already received outside Paystack. This confirms the user's investment and reserves the selected units." : "Enter the reference for an existing Paystack payment. We will check its status and confirm the investment when payment is successful."}</p>
      {manual && loading ? <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" />Loading available produce...</p> : loadError ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{loadError}<button type="button" onClick={() => { setLoadError(""); setLoading(true); setRevision(value => value + 1); }} className="ml-3 font-semibold underline">Retry</button></p> : manual && !produces.length ? <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-600">No produce with available units and an open track is currently available.</p> : <form onSubmit={submit} className="space-y-5">
        <fieldset disabled={saving || otpSent} className="space-y-5 disabled:opacity-70">
          {manual && <>
            <label className="block text-xs font-semibold text-slate-600">User email<input type="email" required maxLength={254} autoComplete="email" value={form.email} onChange={e => change("email", e.target.value)} placeholder="user@example.com" className={inputClass} /><span className="mt-2 block font-normal text-slate-400">Use the email of an existing active account.</span></label>
            <div className="grid gap-5 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">Produce<select required value={form.produceId} onChange={e => change("produceId", e.target.value)} className={inputClass}><option value="">Select produce</option>{produces.map(item => <option key={item._id} value={item._id}>{item.title}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">Track<select required disabled={!produce} value={form.trackId} onChange={e => change("trackId", e.target.value)} className={inputClass}><option value="">Select track</option>{produce?.tracks.map(track => <option key={track._id} value={track._id}>{track.name}</option>)}</select></label></div>
            <div className="grid gap-5 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">Number of units<input type="number" required step="1" min={produce?.minimumUnit ?? 1} max={maximum || undefined} disabled={!produce} value={form.units} onChange={e => change("units", e.target.value)} placeholder="Enter units" className={inputClass} />{produce && <span className="mt-2 block font-normal text-slate-400">{produce.minimumUnit} to {maximum} units per payment</span>}</label>
            <label className="text-xs font-semibold text-slate-600">Amount received (NGN)<input type="number" required step="0.01" min="0.01" value={form.amount} onChange={e => change("amount", e.target.value)} placeholder="0.00" className={inputClass} /></label></div>
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4"><div className="flex justify-between gap-4 text-sm text-slate-600"><span>Price per unit</span><span>{produce ? money(produce.price) : "Select produce"}</span></div><div className="mt-3 flex justify-between gap-4 border-t border-emerald-100 pt-3 text-sm font-bold text-slate-900"><span>Investment total</span><span>{money(total)}</span></div></div>
          </>}
          <label className="block text-xs font-semibold text-slate-600">{manual ? "Payment reference / receipt number" : "Paystack reference"}<input required maxLength={200} value={form.reference} onChange={e => change("reference", e.target.value)} placeholder={manual ? "Bank transfer or receipt reference" : "Enter Paystack transaction reference"} className={inputClass} /><span className="mt-2 block font-normal text-slate-400">{manual ? "Use a unique reference for the payment received." : "Find this reference in the Paystack receipt or dashboard."}</span></label>
          {manual && <label className="block text-xs font-semibold text-slate-600">Notes <span className="font-normal text-slate-400">(optional)</span><textarea maxLength={1000} rows={3} value={form.note} onChange={e => change("note", e.target.value)} placeholder="Add any useful payment context" className={inputClass} /></label>}
        </fieldset>
        {manual && otpSent && <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5">
          <h3 className="text-sm font-bold text-slate-900">Verify your admin email</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">Enter the six-digit code sent to <strong>{otpEmail}</strong>. The code expires in 10 minutes and authorizes only the payment details above.</p>
          <label className="mt-4 block text-xs font-semibold text-slate-600">Verification code<input required type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} disabled={saving} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="000000" className={`${inputClass} max-w-60 text-center font-mono text-xl tracking-[0.4em]`} /></label>
          <div className="mt-4 flex flex-wrap gap-4 text-xs font-semibold"><button type="button" disabled={saving || resendCooldown} onClick={resend} className="text-primary underline disabled:text-slate-400 disabled:no-underline">{resendCooldown ? "Resend available in one minute" : "Resend code"}</button><button type="button" disabled={saving} onClick={() => { setOtpSent(false); setOtp(""); setError(""); }} className="text-slate-600 underline disabled:opacity-50">Edit payment details</button></div>
        </section>}
        {error && <p role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end"><button type="button" disabled={saving} onClick={onClose} className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 disabled:opacity-50">Cancel</button><button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving && <Loader2 size={16} className="animate-spin" />}{saving ? "Processing..." : manual ? otpSent ? "Verify code & record payment" : "Send verification code" : "Verify payment"}</button></div>
      </form>}
    </>}
  </DetailDialog>;
}
