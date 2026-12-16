import { useEffect, useState } from 'react'
import { Activity, ArrowLeft, BriefcaseBusiness, CalendarDays, CheckCircle2, ClipboardList, LogOut, ShieldCheck, UserRound, Wrench } from 'lucide-react'
import { allRows, api, csrf } from './api'

const tabs = [['menu', 'Menu', UserRound], ['jobs', 'Jobs', BriefcaseBusiness], ['plan', 'Our Plan', ShieldCheck], ['calls', 'Pending Calls', ClipboardList], ['status', 'Active', Activity]]
const labelStatus = value => ({ ACTIVE: 'Active', INACTIVE: 'Inactive', PENDING: 'Awaiting approval', ASSIGNED: 'Assigned', COMPLETED: 'Completed', CANCELLED: 'Cancelled', GOLD: 'Gold', SILVER: 'Silver', NONE: 'No plan' }[value] || value || '—')
const dateText = value => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

export default function TechnicianPortal() {
  const [tech, setTech] = useState(null), [tab, setTab] = useState('menu'), [mode, setMode] = useState('login')
  const [services, setServices] = useState([]), [jobs, setJobs] = useState([]), [calls, setCalls] = useState([])
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const refresh = async () => {
    if (tab === 'jobs') setJobs(await allRows('/tech-portal/jobs/'))
    if (tab === 'calls') setCalls(await allRows('/tech-portal/pending-calls/'))
  }
  useEffect(() => { csrf().then(() => api('/tech-portal/auth/me/')).then(setTech).catch(() => setTech(null)).finally(() => setBusy(false)); allRows('/tech-portal/services/').then(setServices).catch(() => {}) }, [])
  useEffect(() => { if (tech && ['jobs', 'calls'].includes(tab)) refresh().catch(e => setError(e.message)) }, [tech, tab])

  const submitAuth = async e => {
    e.preventDefault(); setBusy(true); setError(''); setNotice('')
    const form = new FormData(e.currentTarget)
    const payload = Object.fromEntries(form.entries())
    if (mode === 'register') payload.services = form.getAll('services').map(Number)
    try {
      await csrf()
      const profile = await api(`/tech-portal/auth/${mode}/`, { method: 'POST', body: payload })
      setTech(profile); setTab('menu')
      if (mode === 'register') setNotice(`Registration complete. Your Technician ID is ${profile.technician_id}. Save it for your next sign in.`)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const setAvailability = async status => {
    setBusy(true); setError('')
    try { await csrf(); const p = await api('/tech-portal/status/', { method: 'POST', body: { status } }); setTech(p); setNotice(`Your availability is now ${labelStatus(status).toLowerCase()}.`) }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const accept = async id => {
    setError('')
    try { await csrf(); await api(`/tech-portal/pending-calls/${id}/accept/`, { method: 'POST', body: {} }); setNotice('Call assigned to you.'); await refresh() }
    catch (e) { setError(e.message); await refresh().catch(() => {}) }
  }
  const signOut = async () => { try { await csrf(); await api('/tech-portal/auth/me/', { method: 'POST', body: {} }) } catch {} setTech(null); setMode('login'); setTab('menu') }

  if (!tech) return <div className="tech-auth-page"><div className="tech-auth-card"><a className="tech-back" href="/"><ArrowLeft size={15}/> Quick Care CRM</a><div className="tech-logo">QC</div><div className="tech-eyebrow">TECHNICIAN PORTAL</div><h1>{mode === 'login' ? 'Welcome back' : 'Join our service team'}</h1><p>{mode === 'login' ? 'Sign in with your Technician ID and password.' : 'Create your technician profile to get started.'}</p>
    <form onSubmit={submitAuth} className="tech-auth-form">
      {mode === 'login' ? <><label>Technician ID<input name="technician_id" required autoComplete="username" placeholder="e.g. TECH-12345678"/></label><label>Password<input name="password" required type="password" autoComplete="current-password"/></label></> : <>
        <label>Full name<input name="name" required maxLength="160"/></label><label>Phone number<input name="phone" required maxLength="20" type="tel"/></label><label>Alternate number<input name="alternate_number" maxLength="20" type="tel"/></label><div className="tech-form-row"><label>City<input name="city" required maxLength="100"/></label><label>Area preference<input name="area" maxLength="180"/></label></div>
        <label>Services covered</label><div className="tech-service-checks">{services.map(s => <label key={s.id}><input name="services" type="checkbox" value={s.id}/><span><b>{s.name}</b>{s.description && <small>{s.description}</small>}</span></label>)}</div>
        <div className="tech-form-row"><label>Experience<input name="experience" maxLength="80" placeholder="Years / skill level"/></label><label>Team members<input name="team_members" type="number" min="1" max="100" defaultValue="1"/></label></div>
        <label>Create password<input name="password" type="password" required minLength="12" autoComplete="new-password"/><small>Use at least 12 characters.</small></label>
      </>}
      {error && <div className="tech-error">{error}</div>}<button disabled={busy} className="tech-primary">{busy ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Register'}</button>
    </form><button className="tech-mode-link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>{mode === 'login' ? 'New technician? Register here' : 'Already registered? Sign in'}</button><div className="tech-auth-foot"><ShieldCheck size={14}/> Secure technician account</div></div></div>

  const fullName = tech.name || 'Technician'
  return <div className="tech-portal"><header className="tech-hero"><div className="tech-avatar">👨‍🔧</div><div className="tech-name">{fullName}</div><div className="tech-phone">{tech.phone}</div><div className="tech-id">Tech ID: {tech.technician_id}</div><button className="tech-logout" onClick={signOut}><LogOut size={16}/><span>Sign out</span></button></header>
    <main className="tech-content">
      {error && <div className="tech-error">{error}</div>}{notice && <div className="tech-notice"><CheckCircle2 size={16}/>{notice}<button onClick={() => setNotice('')}>×</button></div>}
      {tab === 'menu' && <><div className="tech-card-grid">
        <InfoCard label="City" value={tech.city}/><InfoCard label="Services" value={(tech.service_names || []).join(', ') || 'No services selected'}/><InfoCard label="Technician ID" value={tech.technician_id}/><InfoCard label="Area Preference" value={tech.area || '—'}/><InfoCard label="Status" value={labelStatus(tech.status)} tone={tech.status.toLowerCase()}/><InfoCard label="Joining Date" value={dateText(tech.created_at?.slice(0, 10))}/><InfoCard label="Phone" value={tech.phone}/><InfoCard label="Experience / Team" value={`${tech.experience || 'Experience not added'} · ${tech.team_members} member${tech.team_members === 1 ? '' : 's'}`}/>
      </div><div className="tech-detail-card"><div><b>Welcome, {fullName}</b><p>Your technician profile and availability are managed here.</p></div><button className="tech-outline" onClick={() => setTab('status')}>Manage availability</button></div></>}
      {tab === 'jobs' && <section className="tech-section"><div className="tech-section-heading"><div><small>YOUR WORK</small><h2>Assigned Jobs</h2></div><span>{jobs.length} jobs</span></div>{jobs.length ? <div className="tech-job-list">{jobs.map(j => <JobCard key={j.id} job={j}/>)}</div> : <TechEmpty text="No jobs have been assigned to you yet."/>}</section>}
      {tab === 'calls' && <section className="tech-section"><div className="tech-section-heading"><div><small>AVAILABLE IN {tech.city?.toUpperCase()}</small><h2>Pending Calls</h2></div><span>{calls.length} calls</span></div>{tech.status !== 'ACTIVE' && <div className="tech-call-hint">Set your status to active to accept a call.</div>}{calls.length ? <div className="tech-job-list">{calls.map(j => <JobCard key={j.id} job={j} accept={() => accept(j.id)} disabled={tech.status !== 'ACTIVE'}/>)}</div> : <TechEmpty text="No pending calls are available in your city."/>}</section>}
      {tab === 'plan' && <section className="tech-section"><div className="tech-section-heading"><div><small>MEMBERSHIP</small><h2>Our Plan</h2></div></div><div className="tech-plan-card"><div className="tech-plan-icon"><ShieldCheck size={23}/></div><small>CURRENT PLAN</small><h2>{labelStatus(tech.plan)}</h2><p>Wallet balance</p><strong>₹{Number(tech.balance || 0).toLocaleString('en-IN')}</strong><div className="tech-plan-foot">Last recharge: {tech.last_recharge_at ? new Date(tech.last_recharge_at).toLocaleDateString('en-IN') : 'No recharge recorded'}</div></div></section>}
      {tab === 'status' && <section className="tech-section"><div className="tech-section-heading"><div><small>JOB AVAILABILITY</small><h2>Active / Inactive</h2></div></div>{tech.status === 'PENDING' ? <div className="tech-call-hint">Your registration is awaiting administrator approval. Availability controls will unlock after approval.</div> : <div className="tech-status-card"><div className={`tech-status-mark ${tech.status.toLowerCase()}`}><Activity size={24}/></div><div><b>You are {labelStatus(tech.status).toLowerCase()}</b><p>{tech.status === 'ACTIVE' ? 'Admins can see and assign jobs to you. You can also accept pending calls.' : 'You will not appear in the admin assignment list while inactive.'}</p></div><div className="tech-status-actions"><button disabled={busy || tech.status === 'ACTIVE'} className={`tech-status-button ${tech.status === 'ACTIVE' ? 'selected' : ''}`} onClick={() => setAvailability('ACTIVE')}>Set Active</button><button disabled={busy || tech.status === 'INACTIVE'} className={`tech-status-button ${tech.status === 'INACTIVE' ? 'selected' : ''}`} onClick={() => setAvailability('INACTIVE')}>Set Inactive</button></div></div>}</section>}
    </main>
    <nav className="tech-bottom-nav">{tabs.map(([id, title, Icon]) => <button key={id} className={tab === id ? 'selected' : ''} onClick={() => { setTab(id); setError(''); setNotice('') }}><Icon size={16}/><span>{id === 'status' ? labelStatus(tech.status) : title}</span></button>)}</nav>
  </div>
}

function InfoCard({ label, value, tone }) { return <div className="tech-info-card"><b>{label}</b><span className={tone ? `tech-tone ${tone}` : ''}>{value || '—'}</span></div> }
function TechEmpty({ text }) { return <div className="tech-empty"><ClipboardList size={24}/><b>Nothing to show</b><span>{text}</span></div> }
function JobCard({ job, accept, disabled }) { return <article className="tech-job-card"><div className="tech-job-head"><b>{job.booking_id}</b><span className={`tech-job-status ${job.status.toLowerCase()}`}>{labelStatus(job.status)}</span></div><h3>{job.customer_name}</h3><div className="tech-job-meta"><span><Wrench size={14}/>{job.service_name}</span><span><CalendarDays size={14}/>{dateText(job.preferred_date)} · {job.preferred_time?.slice(0, 5)}</span></div><p>{job.city}, {job.area}</p>{job.phone && <a href={`tel:${job.phone}`} className="tech-customer-phone">{job.phone}</a>}{job.notes && <p className="tech-job-notes">{job.notes}</p>}{accept && <button disabled={disabled} className="tech-primary tech-accept" onClick={accept}>Accept call</button>}</article> }
