import { useEffect, useRef, useState } from 'react';

const saved = () => { try { return JSON.parse(sessionStorage.getItem('session')); } catch { return null; } };
const tint = {
  Present: 'bg-green/10 text-green', Approved: 'bg-green/10 text-green',
  Absent: 'bg-clay/10 text-clay', Rejected: 'bg-clay/10 text-clay', Pending: 'bg-amber/25 text-ochre',
};
const Status = ({ v }) => <span className={`inline-block rounded-md px-2 py-0.5 font-bold ${tint[v]}`}>{v}</span>;

function Toast({ toast, onClose }) {
  useEffect(() => { if (!toast) return; const t = setTimeout(onClose, 7000); return () => clearTimeout(t); }, [toast]);
  if (!toast) return null;
  return <div role="status" className={`fixed top-4 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-lg rounded-xl p-4 text-white shadow-2xl flex gap-3 items-start ${toast.bad ? 'bg-clay' : 'bg-green'}`}>
    <div className="flex-1"><b className="text-base">{toast.title}</b><div>{toast.text}</div></div>
    <button className="underline font-bold cursor-pointer" onClick={onClose}>Close</button>
  </div>;
}

function Modal({ onClose, locked, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); ref.current.querySelector('textarea')?.focus(); }, []);
  return <dialog ref={ref} onClose={onClose} onCancel={e => locked && e.preventDefault()}
    className="m-auto w-[92%] max-w-lg rounded-xl bg-white text-ink p-0 shadow-2xl backdrop:bg-ink/60">
    <div className="p-5">
      <div className="flex justify-end"><button className="btn-quiet" disabled={locked} onClick={onClose}>Close</button></div>
      {children}
    </div>
  </dialog>;
}

const when = s => s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString() : '';

async function api(path, token, body) {
  const res = await fetch('/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Cannot reach the server'), { status: res.status });
  return data;
}

export default function App() {
  const [session, setSession] = useState(saved);
  const signIn = s => { sessionStorage.setItem('session', JSON.stringify(s)); setSession(s); };
  const signOut = () => { sessionStorage.removeItem('session'); setSession(null); };
  if (!session) { document.title = 'Zerebrokid School ERP'; return <Login onDone={signIn} />; }
  const { user, token } = session;
  document.title = user.school;
  const call = (path, body) => api(path, token, body).catch(e => { if (e.status === 401) signOut(); throw e; });
  return <>
    <header className="bg-green text-white border-b-4 border-amber">
      <div className="max-w-4xl mx-auto px-4 py-5 flex flex-wrap justify-between items-center gap-3">
        <div><div className="font-serif text-3xl sm:text-4xl">{user.school}</div>
          <div className="mt-1 capitalize opacity-90">{user.role}: {user.name}</div></div>
        <button className="btn-quiet text-ink" onClick={signOut}>Log out</button>
      </div>
    </header>
    <main className="max-w-4xl mx-auto p-4">
      {user.role === 'teacher' ? <Teacher call={call} /> : <Principal call={call} />}
    </main>
  </>;
}

function Login({ onDone }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = e => { e.preventDefault(); api('/login', null, { email, password }).then(onDone, x => setError(x.message)); };
  return <div className="min-h-screen flex flex-col justify-center items-center p-4">
    <div className="text-green text-center mb-6"><div className="font-serif text-4xl tracking-widest">ZEREBROKID</div><div className="mt-1 text-muted">School ERP</div></div>
    <form onSubmit={submit} className="panel w-full max-w-sm !p-6">
    <h1 className="mb-4">Log in to your school</h1>
    <label>Email<input className="field" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label>Password<input className="field" type="password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
    {error && <p role="alert" className="text-clay mb-3">{error}</p>}
    <button className="btn w-full">Log in</button>
    </form>
  </div>;
}

function useData(call, paths) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = () => Promise.all(paths.map(p => call(p))).then(d => { setData(d); setError(''); }, e => setError(e.message));
  useEffect(() => { load(); }, []);
  return { data, error, load };
}

const Table = ({ head, empty, children }) => <div className="panel !p-0 overflow-x-auto">
  <table className="w-full"><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table>
  {!children.length && <p className="p-4 text-muted">{empty}</p>}
</div>;

function Teacher({ call }) {
  const { data, error, load } = useData(call, ['/attendance', '/requests']);
  const [record, setRecord] = useState(null);
  const [toast, setToast] = useState(null);
  if (!data) return <p>{error || 'Loading…'}</p>;
  const [attendance, requests] = data;
  const done = text => { setRecord(null); setToast({ title: 'Request sent to the principal', text }); load(); };
  return <>
    <h1>Attendance for your classes</h1>
    <Toast toast={toast} onClose={() => setToast(null)} />
    {error && <p role="alert" className="text-clay">{error}</p>}
    {record && <CorrectionForm key={record.id} record={record} call={call} onDone={done} onCancel={() => setRecord(null)} />}
    <div className="mt-4"><Table head={['Date', 'Class', 'Student', 'Attendance', '']} empty="No attendance recorded yet.">
      {attendance.map(a => <tr key={a.id}>
        <td>{a.date}</td><td>{a.class}</td><td>{a.student}</td><td><Status v={a.status} /></td>
        <td>{a.pending ? <span className="text-ochre">Correction pending</span>
          : <button className="btn-quiet btn-row" onClick={() => { setRecord(a); setToast(null); }}>Correct</button>}</td>
      </tr>)}
    </Table></div>
    <h2>Your correction requests</h2>
    <Table head={['Date', 'Student', 'Change', 'Reason', 'Outcome']} empty="You have not requested any corrections.">
      {requests.map(r => <tr key={r.id}>
        <td>{r.date}</td><td>{r.student}</td><td>{r.original_status} to {r.proposed_status}</td><td>{r.reason}</td>
        <td><Status v={r.status} /><div className="text-muted">{r.decided_by && `${r.decided_by}, ${when(r.decided_at)}`}</div></td>
      </tr>)}
    </Table>
  </>;
}

function CorrectionForm({ record, call, onDone, onCancel }) {
  const other = record.status === 'Present' ? 'Absent' : 'Present';
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = e => {
    e.preventDefault(); setBusy(true);
    call('/requests', { attendanceId: record.id, proposedStatus: other, reason })
      .then(() => onDone('Attendance stays unchanged until it is approved.'))
      .catch(x => { setError(x.message); setBusy(false); });
  };
  return <Modal onClose={onCancel} locked={busy}><form onSubmit={submit}>
    <h2 className="!mt-0">{record.student}, {record.date}</h2>
    <p className="mb-3">Current: <Status v={record.status} /></p>
    <label>Proposed status<select className="field"><option>{other}</option></select></label>
    <label>Reason<textarea className="field" required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
    {error && <p role="alert" className="text-clay mb-2">{error}</p>}
    <button className="btn mr-2" disabled={busy || !reason.trim()}>Submit request</button>
    <button type="button" className="btn-quiet" disabled={busy} onClick={onCancel}>Cancel</button>
  </form></Modal>;
}

function Principal({ call }) {
  const { data, error, load } = useData(call, ['/requests']);
  const [openId, setOpenId] = useState(null);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  if (!data) return <p>{error || 'Loading…'}</p>;
  const [requests] = data;
  const open = requests.find(r => r.id === openId);
  const show = id => { setOpenId(id); setConfirm(''); setToast(null); };
  const decide = async () => {
    setBusy(true);
    try {
      await call(`/requests/${openId}/decision`, { decision: confirm });
      setToast({ bad: confirm === 'Rejected', title: `Request ${confirm.toLowerCase()}`,
        text: `${open.student}, ${open.date}. ${confirm === 'Approved' ? 'Attendance updated.' : 'Attendance unchanged.'}` });
    } catch (e) { setToast({ bad: true, title: 'Decision not saved', text: e.message }); }
    await load(); setOpenId(null); setConfirm(''); setBusy(false);
  };
  const list = (rows, empty) => <Table head={['Date', 'Student', 'Teacher', 'Status', '']} empty={empty}>
    {rows.map(r => <tr key={r.id}>
      <td>{r.date}</td><td>{r.student} ({r.class})</td><td>{r.requested_by}</td><td><Status v={r.status} /></td>
      <td><button className="btn-quiet btn-row" onClick={() => show(r.id)}>Review</button></td>
    </tr>)}
  </Table>;
  return <>
    <h1>Attendance corrections</h1>
    <Toast toast={toast} onClose={() => setToast(null)} />
    {error && <p role="alert" className="text-clay">{error}</p>}
    {open && <Modal onClose={() => setOpenId(null)} locked={busy}>
      <h2 className="!mt-0">{open.student}, class {open.class}, {open.date}</h2>
      <div className="grid grid-cols-2 gap-3 my-3">
        <div className="bg-sand rounded-lg p-3">Original<div className="text-xl"><Status v={open.original_status} /></div></div>
        <div className="bg-sand rounded-lg p-3">Proposed<div className="text-xl"><Status v={open.proposed_status} /></div></div>
      </div>
      <p>“{open.reason}”</p>
      <p className="text-muted my-2">Requested by {open.requested_by}, {when(open.requested_at)}. Attendance now: {open.current_status}.</p>
      {open.status !== 'Pending' ? <p><Status v={open.status} /> by {open.decided_by}, {when(open.decided_at)}</p>
        : confirm ? <p>Mark this request {confirm.toLowerCase()}? This is final.
            <button className="btn mx-2" disabled={busy} onClick={decide}>Confirm</button>
            <button className="btn-quiet" disabled={busy} onClick={() => setConfirm('')}>Go back</button></p>
          : <><button className="btn mr-2" onClick={() => setConfirm('Approved')}>Approve</button>
            <button className="btn-quiet text-clay" onClick={() => setConfirm('Rejected')}>Reject</button></>}
    </Modal>}
    <h2>Waiting for you <span className="count">{requests.filter(r => r.status === 'Pending').length}</span></h2>{list(requests.filter(r => r.status === 'Pending'), 'Nothing to review.')}
    <h2>Decided</h2>{list(requests.filter(r => r.status !== 'Pending'), 'No decisions yet.')}
  </>;
}