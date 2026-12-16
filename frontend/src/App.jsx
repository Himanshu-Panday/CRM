import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, BadgeIndianRupee, Bell, BriefcaseBusiness, Database,
  CalendarDays, Check, ChevronDown, ClipboardList, FileCheck2, FileText, Filter, Gauge, LayoutDashboard,
  LogOut, Menu, MoreHorizontal, Plus, Search, Settings, ShieldCheck, UserCog, UserRound, Users,
  Wrench, X,
} from 'lucide-react'
import { allRows, api, csrf, rows } from './api'
import TechnicianPortal from './TechnicianPortal'

const routes = {
  admin: [
    ['dashboard', 'Dashboard', Gauge], ['assign', 'Assign Job', ClipboardList], ['new-booking', 'Create Booking', Plus],
    ['pending', 'Pending Work', CalendarDays], ['technicians', 'Registered Technicians', Wrench], ['services', 'Services', Wrench], ['data-collection', 'Data Collection', Database],
    ['balances', 'Add Balance', BadgeIndianRupee], ['plans', 'Active Plans', ShieldCheck],
    ['payments', 'Technician History', Activity], ['daily-active', 'Daily Active', Check],
    ['agreements', 'Technician Agreement', FileCheck2], ['invoices', 'Invoices', FileText],
    ['users', 'Add Employee', Users], ['settings', 'Settings', Settings],
  ],
  operator: [
    ['dashboard', 'Dashboard', Gauge], ['register', 'New Registration', Plus],
    ['technicians', 'All Technicians', Wrench], ['data-collection', 'Data Collection', Database], ['pending', 'Pending Calls', CalendarDays],
    ['assign', 'Assign Calls', ClipboardList], ['plans', 'Active Plans', ShieldCheck],
  ],
}
const titleMap = Object.fromEntries([...routes.admin, ...routes.operator].map(([id, title]) => [id, title]))
const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const date = value => value ? new Date(`${value}`.includes('T') ? value : `${value}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
const time = value => value ? String(value).slice(0, 5) : '—'
const initials = value => (value || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()
const displayStatus = value => ({ ACTIVE: 'Active', PENDING: 'Pending', INACTIVE: 'Inactive', ASSIGNED: 'Assigned', COMPLETED: 'Completed', CANCELLED: 'Cancelled', PAID: 'Paid', SENT: 'Sent', DRAFT: 'Draft', OVERDUE: 'Overdue', GOLD: 'Gold', SILVER: 'Silver', ADMIN: 'Admin', OPERATOR: 'Operator' }[value] || value || '—')
const statusClass = value => String(value || '').toLowerCase()

function StaffApp() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(true)
  const [page, setPage] = useState('dashboard')
  const [data, setData] = useState([])
  const [pageInfo, setPageInfo] = useState({ count: 0, next: false, previous: false })
  const [pageNum, setPageNum] = useState(1)
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [cityFilter, setCityFilter] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [modal, setModal] = useState(null)
  const [toast, setToast] = useState('')
  const [mobileNav, setMobileNav] = useState(false)
  const admin = user?.role === 'ADMIN'
  const setQueryAndReset = value => { setPageNum(1); setQuery(value) }
  const setStatusAndReset = value => { setPageNum(1); setStatusFilter(value) }
  const setCityAndReset = value => { setPageNum(1); setCityFilter(value) }
  const setFromDateAndReset = value => { setPageNum(1); setFromDate(value) }
  const setToDateAndReset = value => { setPageNum(1); setToDate(value) }

  useEffect(() => { csrf().then(() => api('/auth/me/')).then(setUser).catch(() => setUser(null)).finally(() => setChecking(false)) }, [])
  const tell = useCallback(message => { setToast(message); window.setTimeout(() => setToast(''), 2800) }, [])
  const load = useCallback(async () => {
    if (!user) return
    setLoading(true); setError('')
    try {
      let result, extra = null
      const params = new URLSearchParams()
      if (query) params.set('search', query)
      if (statusFilter) params.set('status', statusFilter)
      if (cityFilter) params.set('city', cityFilter)
      if (page !== 'dashboard' && page !== 'agreements') params.set('page', String(pageNum))
      if (page === 'daily-active' && fromDate) params.set('from_date', fromDate)
      if (page === 'daily-active' && toDate) params.set('to_date', toDate)
      const suffix = params.toString() ? `?${params}` : ''
      if (page === 'dashboard') { result = await api('/dashboard/'); extra = result.metrics; setData(result.recent_bookings); setMeta({ metrics: result.metrics, activity: result.activity }) }
      else if (page === 'technicians') result = await rows(`/technicians/${suffix}`)
      else if (page === 'services') result = await rows(`/services/${suffix}`)
      else if (page === 'data-collection') result = await rows(`/data-collection/${suffix}`)
      else if (page === 'pending') { if (!statusFilter) params.set('status', 'PENDING'); result = await rows(`/bookings/?${params}`) }
      else if (page === 'assign') result = await rows(`/bookings/${suffix}`)
      else if (page === 'new-booking') result = await rows(`/bookings/${suffix}`)
      else if (page === 'register') result = await rows(`/technicians/${suffix}`)
      else if (page === 'plans') result = await rows(`/technicians/?plan=active${query ? `&search=${encodeURIComponent(query)}` : ''}&page=${pageNum}`)
      else if (page === 'balances' || page === 'payments') { result = await rows(`/payments/${suffix}`); extra = await rows('/technicians/') }
      else if (page === 'daily-active') result = await rows(`/technician-status/${suffix}`)
      else if (page === 'agreements') result = await api(`/agreements/${suffix}`)
      else if (page === 'invoices') result = await rows(`/invoices/${suffix}`)
      else if (page === 'users') result = await rows(`/team-users/${suffix}`)
      if (page !== 'dashboard') { setData(result || []); setPageInfo(result?.pageInfo || { count: result?.length || 0, next: false, previous: false }); setMeta(extra) }
    } catch (e) { setError(e.message || 'Unable to load records.'); setData([]) }
    finally { setLoading(false) }
  }, [user, page, query, statusFilter, cityFilter, fromDate, toDate, pageNum])
  useEffect(() => { const t = setTimeout(load, query ? 220 : 0); return () => clearTimeout(t) }, [load, query])
  useEffect(() => {
    if (!user || page !== 'technicians') return
    const timer = window.setInterval(() => load(), 5000)
    return () => window.clearInterval(timer)
  }, [user, page, load])

  const onLogin = async (credentials, expectedRole) => {
    try { await csrf(); const u = await api('/auth/login/', { method: 'POST', body: credentials }); if (u.role !== expectedRole) { await api('/auth/logout/', { method: 'POST' }); throw new Error(`This account belongs to the ${u.role === 'ADMIN' ? 'Admin' : 'User'} Panel.`) } setUser(u); setPage('dashboard'); tell('Signed in successfully.') }
    catch (e) { throw e }
  }
  const signOut = async () => { try { await api('/auth/logout/', { method: 'POST' }) } catch {} setUser(null); setPage('dashboard') }
  const refresh = () => load()
  const openModal = (kind, record = null) => setModal({ kind, record })
  const closeModal = () => setModal(null)
  const saved = async message => { closeModal(); tell(message); await load() }
  const exportFile = async kind => { try { const blob = await api(`/exports/${kind}/`); const href = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = href; a.download = `quick-care-${kind}.csv`; a.click(); URL.revokeObjectURL(href) } catch (e) { tell(e.message) } }

  if (checking) return <div className="boot"><div className="spinner"/>Loading workspace…</div>
  if (!user) return <Login onLogin={onLogin} />
  const nav = routes[admin ? 'admin' : 'operator']
  const currentTitle = titleMap[page] || 'Dashboard'
  const heading = page === 'dashboard' ? `Welcome, ${user.first_name || user.username} 👋` : currentTitle
  const subtitle = {
    dashboard: 'Here’s an overview of your service operations today.', technicians: admin ? 'Search and manage your registered service technicians.' : 'Browse technicians by name, service, city or availability.', services: 'Define the service names and descriptions used throughout your workspace.', 'data-collection': 'Manually record and search names, cities, services, and contact details.',
    assign: admin ? 'Assign technicians to incoming customer bookings.' : 'Match an available technician to each customer call.',
    pending: admin ? 'Review new bookings that are waiting for assignment.' : 'Review customer calls that still need a technician.',
    'new-booking': 'Capture a service request and schedule a customer visit.', register: 'Register a technician and record their service coverage.',
    plans: 'View technician memberships, wallet balances and last recharge dates.', balances: 'Recharge a technician wallet and review the payment ledger.', payments: 'Review technician balance and plan payment history.',
    'daily-active': 'Review technician availability submissions by date.', agreements: 'Search technician agreement acceptance records.',
    invoices: 'Create and track invoices for customer service work.', users: 'Create and maintain staff access to this workspace.', settings: 'Update your profile and account password.',
  }[page]
  const goPage = id => { setPage(id); setPageNum(1) }
  const action = page === 'dashboard' && admin ? <button className="button primary" onClick={() => openModal('booking')}><Plus size={16}/> Create Booking</button>
    : page === 'technicians' && admin ? <button className="button primary" onClick={() => openModal('technician')}><Plus size={16}/> Add Technician</button>
    : page === 'register' ? <button className="button primary" onClick={() => openModal('technician')}><Plus size={16}/> New Registration</button>
    : page === 'services' ? <button className="button primary" onClick={() => openModal('service')}><Plus size={16}/> Add Service</button>
    : page === 'data-collection' ? <button className="button primary" onClick={() => openModal('collection')}><Plus size={16}/> Add Entry</button>
    : page === 'balances' ? <button className="button primary" onClick={() => openModal('balance')}><Plus size={16}/> Add Balance</button>
    : page === 'invoices' ? <button className="button primary" onClick={() => openModal('invoice')}><Plus size={16}/> Create Invoice</button>
    : page === 'users' ? <button className="button primary" onClick={() => openModal('employee')}><Plus size={16}/> Add Employee</button>
    : page === 'new-booking' ? <button className="button primary" onClick={() => openModal('booking')}><Plus size={16}/> Create Booking</button>
    : null

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
      <div className="brand"><div className="brand-icon">QC</div><div><b>Quick Care</b><span>Solution · CRM</span></div></div>
      <div className="side-section">MAIN MENU</div>
      <nav>{nav.map(([id, label, Icon]) => <button key={id} className={`nav-item ${page === id ? 'selected' : ''}`} onClick={() => { setPage(id); setQuery(''); setStatusFilter(''); setFromDate(''); setToDate(''); setPageNum(1); setMobileNav(false) }}><Icon size={17}/><span>{label}</span>{id === 'pending' && <span className="nav-pill">{meta?.metrics?.pending_bookings || ''}</span>}</button>)}</nav>
      <div className="side-bottom"><div className="account-card"><div className="account-shield"><ShieldCheck size={17}/></div><div><b>Secure workspace</b><span>Access is role protected</span></div></div><div className="side-user"><div className="avatar">{initials(user.first_name || user.username)}</div><div className="user-name"><b>{user.first_name ? `${user.first_name} ${user.last_name}`.trim() : user.username}</b><span>{admin ? 'Administrator' : 'Operations User'}</span></div><button className="icon-plain" title="Sign out" onClick={signOut}><LogOut size={16}/></button></div></div>
    </aside>
    {mobileNav && <button aria-label="Close menu" className="mobile-overlay" onClick={() => setMobileNav(false)} />}
    <main className="main-area">
      <header className="topbar"><button className="hamburger icon-plain" onClick={() => setMobileNav(!mobileNav)}><Menu size={19}/></button><div className="breadcrumb">Quick Care <span>/</span> <b>{currentTitle}</b></div><div className="top-right"><span className="today">{new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date())}</span><button className="icon-button" title="Notifications" onClick={() => tell('You are all caught up.')}><Bell size={17}/><i/></button><button className="top-avatar" onClick={() => setPage('settings')}>{initials(user.first_name || user.username)}</button></div></header>
      <section className="content"><div className="page-heading"><div><div className="overline">{page === 'dashboard' ? 'WORKSPACE OVERVIEW' : 'QUICK CARE SOLUTION'}</div><h1>{heading}</h1><p>{subtitle}</p></div><div className="heading-actions">{action}</div></div>
        {error && <div className="error-banner">{error}<button onClick={load}><ArrowRight size={14}/> Retry</button></div>}
        {loading && <div className="loading-line"><span/> Updating records…</div>}
        {page === 'dashboard' && <Dashboard data={data} meta={meta} admin={admin} onPage={goPage} onRow={(kind, row) => openModal(admin ? kind : 'assign', row)} />}
        {page === 'technicians' && <Technicians data={data} admin={admin} query={query} setQuery={setQueryAndReset} city={cityFilter} setCity={setCityAndReset} status={statusFilter} setStatus={setStatusAndReset} onRow={admin ? openModal : () => {}} onExport={admin ? () => exportFile('technicians') : undefined} />}
        {page === 'services' && <ServiceCatalog data={data} query={query} setQuery={setQueryAndReset} onEdit={openModal} />}
        {page === 'data-collection' && <CollectionEntries data={data} query={query} setQuery={setQueryAndReset} onEdit={openModal} />}
        {(page === 'assign' || page === 'pending' || page === 'new-booking') && <Bookings data={data} mode={page} admin={admin} query={query} setQuery={setQueryAndReset} status={statusFilter} setStatus={setStatusAndReset} onRow={(kind, row) => openModal(page === 'assign' || page === 'pending' ? 'assign' : 'booking', row)} onNew={() => openModal('booking')} onExport={() => exportFile('bookings')} />}
        {page === 'register' && <Technicians data={data} admin={false} query={query} setQuery={setQueryAndReset} city={cityFilter} setCity={setCityAndReset} status={statusFilter} setStatus={setStatusAndReset} onRow={() => {}} onRegister={() => openModal('technician')} />}
        {page === 'plans' && <Plans data={data} admin={admin} query={query} setQuery={setQueryAndReset} onRecharge={t => openModal('balance', t)} />}
        {(page === 'balances' || page === 'payments') && <Payments data={data} technicians={meta || []} admin={admin} query={query} setQuery={setQueryAndReset} onExport={() => exportFile('payments')} onRecharge={() => openModal('balance')} />}
        {page === 'daily-active' && <DailyActive data={data} query={query} setQuery={setQueryAndReset} fromDate={fromDate} setFromDate={setFromDateAndReset} toDate={toDate} setToDate={setToDateAndReset} onExport={() => exportFile('daily-active')} />}
        {page === 'agreements' && <Agreements data={data} query={query} setQuery={setQueryAndReset} />}
        {page === 'invoices' && <Invoices data={data} query={query} setQuery={setQueryAndReset} status={statusFilter} setStatus={setStatusAndReset} onRow={openModal} />}
        {page === 'users' && <TeamUsers data={data} onNew={() => openModal('employee')} onEdit={openModal} />}
        {page === 'settings' && <SettingsPage user={user} onSave={async patch => { const u = await api('/auth/me/', { method: 'PATCH', body: patch }); setUser(u); tell('Profile updated.') }} onPassword={async values => { await api('/auth/change-password/', { method: 'POST', body: values }); tell('Password changed successfully.') }} />}
        {pageInfo.count > 25 && page !== 'dashboard' && page !== 'settings' && <Pagination page={pageNum} count={pageInfo.count} hasNext={pageInfo.next} hasPrevious={pageInfo.previous} onChange={setPageNum} />}
      </section>
    </main>
    {modal && <RecordModal modal={modal} close={closeModal} saved={saved} tell={tell} />}
    <div className={`toast ${toast ? 'visible' : ''}`} role="status">{toast}</div>
  </div>
}

function Login({ onLogin }) {
  const [role, setRole] = useState('ADMIN'), [username, setUsername] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const submit = async e => { e.preventDefault(); setError(''); setBusy(true); try { await onLogin({ username, password }, role) } catch (err) { setError(err.message) } finally { setBusy(false) } }
  return <div className="login-page"><section className="login-welcome"><div className="login-brand"><div className="brand-icon">QC</div><div><b>Quick Care Solution</b><span>Service management</span></div></div><div className="welcome-copy"><div className="overline">SERVICE OPERATIONS PLATFORM</div><h1>Welcome back<br/>to Quick Care.</h1><p>Manage service requests, technician assignments and customer care from one secure workspace.</p><div className="login-feature"><span><ShieldCheck size={17}/></span> Secure, role-based access for your team</div></div><div className="welcome-foot">Quick Care Solution · RepairMitra CRM</div><div className="orb orb-one"/><div className="orb orb-two"/></section><section className="login-form-side"><form className="login-form" onSubmit={submit}><div className="eyebrow">ACCOUNT SIGN IN</div><h2>Sign in to your panel</h2><p className="muted">Use your workspace account to continue.</p><label>Panel</label><div className="role-toggle"><button type="button" className={role === 'ADMIN' ? 'active' : ''} onClick={() => { setRole('ADMIN'); setUsername('') }}>Admin Panel</button><button type="button" className={role === 'OPERATOR' ? 'active' : ''} onClick={() => { setRole('OPERATOR'); setUsername('') }}>User Panel</button></div><label htmlFor="username">Username</label><div className="login-input"><UserRound size={16}/><input id="username" autoComplete="username" required value={username} onChange={e => setUsername(e.target.value)} placeholder="Enter your username"/></div><label htmlFor="password">Password</label><div className="login-input"><ShieldCheck size={16}/><input id="password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password"/></div>{error && <div className="form-error">{error}</div>}<button className="button login-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign In'} <ArrowRight size={16}/></button><div className="login-security"><ShieldCheck size={14}/> Your connection is protected by secure sign-in.</div><a className="tech-entry-link" href="/tech-portal/">Technician? Sign in or register here</a></form></section></div>
}

function Dashboard({ data, meta, admin, onPage, onRow }) {
  const m = meta?.metrics || {}
  return <><div className="stat-grid">{[
    ['Total Technicians', m.technicians || 0, Users, 'Across your service network'], ['Active Technicians', m.active_technicians || 0, Wrench, 'Currently available'],
    [admin ? 'Pending Work' : 'Jobs Assigned', admin ? m.pending_bookings || 0 : m.assigned_bookings || 0, ClipboardList, admin ? 'Awaiting assignment' : 'Assigned to technicians'],
    ['Jobs This Month', m.jobs_this_month || 0, CalendarDays, 'Customer service requests'],
  ].map(([label, value, Icon, hint]) => <div className="stat-card" key={label}><div className="stat-caption">{label}<span className="stat-icon"><Icon size={17}/></span></div><strong>{value}</strong><small>{hint}</small></div>)}</div><div className="dashboard-columns"><section className="panel overview-panel"><div className="panel-title"><div><h2>Customer bookings</h2><p>Latest service requests in your panel</p></div><button className="text-button" onClick={() => onPage(admin ? 'assign' : 'pending')}>View all <ArrowRight size={14}/></button></div><BookingTable data={data || []} compact onRow={onRow}/></section><section className="panel activity-panel"><div className="panel-title"><div><h2>Recent activity</h2><p>Updates from your workspace</p></div><Activity size={17} className="muted-icon"/></div><div className="activity-list">{(meta?.activity || []).length ? meta.activity.map(item => <div className="activity-item" key={item.id}><span className="activity-mark"><Activity size={14}/></span><div><b>{item.message}</b><small>{item.actor_name || 'System'} · {new Date(item.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</small></div></div>) : <Empty message="No activity has been recorded yet."/>}</div></section></div><div className={`dashboard-bottom ${admin ? '' : 'operator-dashboard'}`}><div className="panel report-card"><div className="panel-title"><div><h2>Service summary</h2><p>Current booking status</p></div></div><div className="summary-bars"><SummaryBar label="Pending" value={m.pending_bookings} total={Math.max(1, m.jobs_this_month)} color="amber"/><SummaryBar label="Assigned" value={m.assigned_bookings} total={Math.max(1, m.jobs_this_month)} color="blue"/><SummaryBar label="Completed" value={m.completed_bookings} total={Math.max(1, m.jobs_this_month)} color="green"/></div></div><div className="panel collections-card"><div className="panel-title"><div><h2>Plan collections</h2><p>This month</p></div><span className="collection-icon"><BadgeIndianRupee size={17}/></span></div><strong>{money(m.plan_collections)}</strong><small>Technician plan recharges recorded</small><button className="text-button" onClick={() => onPage(admin ? 'payments' : 'plans')}>Open {admin ? 'payment history' : 'active plans'} <ArrowRight size={14}/></button></div></div></>
}
function SummaryBar({ label, value = 0, total = 1, color }) { return <div className="summary-bar"><div><span>{label}</span><b>{value || 0}</b></div><div className="bar-track"><i className={color} style={{ width: `${Math.min(100, (Number(value || 0) / Number(total || 1)) * 100)}%` }}/></div></div> }
function Pagination({ page, count, hasNext, hasPrevious, onChange }) { const pages = Math.max(1, Math.ceil(count / 25)); return <div className="pagination"><span>Showing page <b>{page}</b> of <b>{pages}</b> · {count} records</span><div><button className="button secondary compact-button" disabled={!hasPrevious} onClick={() => onChange(Math.max(1, page - 1))}><ArrowLeft size={13}/> Previous</button><button className="button secondary compact-button" disabled={!hasNext} onClick={() => onChange(page + 1)}>Next <ArrowRight size={13}/></button></div></div> }

function PageToolbar({ title, count, children }) { return <div className="table-toolbar"><div className="table-title"><b>{title}</b>{count !== undefined && <span>{count} records</span>}</div><div className="toolbar-tools">{children}</div></div> }
function SearchBox({ value, onChange, placeholder = 'Search by name, phone or ID' }) { return <label className="search-box"><Search size={15}/><input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}/></label> }
function StatusSelect({ value, onChange, options = ['PENDING', 'ASSIGNED', 'COMPLETED', 'CANCELLED'] }) { return <select className="control compact" value={value} onChange={e => onChange(e.target.value)}><option value="">All Status</option>{options.map(x => <option key={x} value={x}>{displayStatus(x)}</option>)}</select> }
function Empty({ message = 'No records match your filters.' }) { return <div className="empty"><span><ClipboardList size={20}/></span><b>No records found</b><small>{message}</small></div> }
function Badge({ value }) { return <span className={`badge ${statusClass(value)}`}>{displayStatus(value)}</span> }
function Person({ name, sub }) { return <div className="person"><div className="avatar">{initials(name)}</div><div><b>{name || '—'}</b>{sub && <small>{sub}</small>}</div></div> }
function TableFrame({ children, className = '' }) { return <div className={`table-wrap ${className}`}><table>{children}</table></div> }
function BookingTable({ data = [], compact = false, onRow }) { return <TableFrame><thead><tr><th>Booking ID</th><th>Customer Name</th>{!compact && <th>Phone</th>}<th>City / Area</th><th>Service</th><th>Preferred Date</th><th>Status</th><th>Action</th></tr></thead><tbody>{data.length ? data.map(b => <tr key={b.id}><td><b className="id-text">{b.booking_id}</b></td><td><Person name={b.customer_name}/></td>{!compact && <td>{b.phone || '—'}</td>}<td>{b.city}<small className="cell-sub">{b.area}</small></td><td>{b.service_name}</td><td>{date(b.preferred_date)}<small className="cell-sub">{time(b.preferred_time)}</small></td><td><Badge value={b.status}/></td><td><button className="icon-plain row-action" onClick={() => onRow('booking', b)} title="Assign or edit booking"><MoreHorizontal size={18}/></button></td></tr>) : <tr><td colSpan="8"><Empty message="Customer bookings will appear here."/></td></tr>}</tbody></TableFrame> }

function Technicians({ data = [], admin, query, setQuery, city, setCity, status, setStatus, onRow, onExport, onRegister }) {
  const cities = [...new Set(data.map(t => t.city).filter(Boolean))]
  return <div className="panel table-panel"><PageToolbar title={admin ? 'Registered Technicians' : 'Technician Directory'} count={data.length}><SearchBox value={query} onChange={setQuery} placeholder="Name, phone, city, service…"/><select className="control compact" value={city} onChange={e => setCity(e.target.value)}><option value="">All Cities</option>{cities.map(c => <option key={c}>{c}</option>)}</select><StatusSelect value={status} onChange={setStatus} options={['ACTIVE', 'PENDING', 'INACTIVE']}/>{admin && onExport && <button className="button secondary compact-button" onClick={onExport}><ArrowDownToLine size={14}/> Export</button>}{!admin && onRegister && <button className="button primary compact-button" onClick={onRegister}><Plus size={14}/> Register</button>}</PageToolbar><TableFrame><thead><tr><th>Technician ID</th><th>Technician Name</th><th>Contact No</th><th>Services</th><th>Working City</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data.length ? data.map(t => <tr key={t.id}><td><b className="id-text">{t.technician_id}</b></td><td><Person name={t.name} sub={t.experience}/></td><td>{t.phone}<small className="cell-sub">{t.alternate_number}</small></td><td><div className="service-tags">{(t.service_names || []).slice(0, 3).map(s => <span key={s}>{s}</span>)}</div></td><td>{t.city}<small className="cell-sub">{t.area}</small></td><td><Badge value={t.status}/></td><td><button className="icon-plain row-action" onClick={() => onRow('technician', t)} title="Edit technician"><MoreHorizontal size={18}/></button></td></tr>) : <tr><td colSpan="7"><Empty message="Register a technician or change your search filters."/></td></tr>}</tbody></TableFrame><div className="table-footer">Showing <b>{data.length}</b> technicians <span>{data.filter(t => t.status === 'ACTIVE').length} active</span></div></div>
}

function ServiceCatalog({ data = [], query, setQuery, onEdit }) { return <div className="panel table-panel"><PageToolbar title="Service Catalog" count={data.length}><SearchBox value={query} onChange={setQuery} placeholder="Search service name or description…"/></PageToolbar><TableFrame><thead><tr><th>Service Name</th><th>Description</th><th>Technicians</th><th>Bookings</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data.length ? data.map(service => <tr key={service.id}><td><b>{service.name}</b></td><td className="description-cell">{service.description || '—'}</td><td>{service.technicians_count || 0}</td><td>{service.bookings_count || 0}</td><td><Badge value={service.is_active ? 'ACTIVE' : 'INACTIVE'}/></td><td><button className="icon-plain row-action" onClick={() => onEdit('service', service)} title="Edit service"><MoreHorizontal size={18}/></button></td></tr>) : <tr><td colSpan="6"><Empty message="Add a service here to make it available in registration, booking and invoice forms."/></td></tr>}</tbody></TableFrame><div className="table-footer">Active services are available as options in all service forms. Deactivated services remain linked to existing records.</div></div> }

function CollectionEntries({ data = [], query, setQuery, onEdit }) { return <div className="panel table-panel"><PageToolbar title="Collected Data" count={data.length}><SearchBox value={query} onChange={setQuery} placeholder="Search name, city, contact or service…"/></PageToolbar><TableFrame><thead><tr><th>Name</th><th>City</th><th>Service</th><th>Contact</th><th>Entered By</th><th>Added On</th><th>Actions</th></tr></thead><tbody>{data.length ? data.map(entry => <tr key={entry.id}><td><b>{entry.name}</b></td><td>{entry.city}</td><td>{entry.service_name}</td><td><a href={`tel:${entry.contact}`} className="contact-link">{entry.contact}</a></td><td>{entry.created_by_name || '—'}</td><td>{new Date(entry.created_at).toLocaleDateString('en-IN')}</td><td>{entry.can_edit ? <button className="icon-plain row-action" onClick={() => onEdit('collection', entry)} title="Edit entry"><MoreHorizontal size={18}/></button> : '—'}</td></tr>) : <tr><td colSpan="7"><Empty message="Manually collected contact records will appear here."/></td></tr>}</tbody></TableFrame><div className="table-footer">Entries are shared across both panels. You can edit or remove entries you added; admins can manage all entries.</div></div> }

function Bookings({ data = [], mode, admin, query, setQuery, status, setStatus, onRow, onNew, onExport }) {
  const title = mode === 'pending' ? 'Pending Work' : mode === 'assign' ? 'Assign Technician to a Booking' : 'Customer Booking List'
  return <div className="panel table-panel"><PageToolbar title={title} count={data.length}><SearchBox value={query} onChange={setQuery} placeholder="Search by name, phone or ID"/><StatusSelect value={status} onChange={setStatus}/>{admin && <button className="button secondary compact-button" onClick={onExport}><ArrowDownToLine size={14}/> Export</button>}{admin && <button className="button primary compact-button" onClick={onNew}><Plus size={14}/> Create Booking</button>}</PageToolbar><BookingTable data={data} onRow={onRow}/><div className="table-footer">Showing <b>{data.length}</b> bookings <span>{data.filter(b => b.status === 'PENDING').length} awaiting assignment</span></div></div>
}

function Plans({ data = [], admin, query, setQuery, onRecharge }) { return <div className="panel table-panel"><PageToolbar title="Technician Active Plans" count={data.length}><SearchBox value={query} onChange={setQuery} placeholder="Technician ID or name…"/></PageToolbar><TableFrame><thead><tr><th>Technician ID</th><th>Name</th><th>Latest Plan</th><th>Balance</th><th>Last Recharge</th><th>Status</th>{admin && <th>Action</th>}</tr></thead><tbody>{data.length ? data.map(t => <tr key={t.id}><td><b className="id-text">{t.technician_id}</b></td><td><Person name={t.name} sub={t.city}/></td><td><span className={`plan-chip ${t.plan.toLowerCase()}`}>{t.plan === 'GOLD' ? '✦ Gold' : '◇ Silver'}</span></td><td><b>{money(t.balance)}</b></td><td>{t.last_recharge_at ? date(t.last_recharge_at) : '—'}</td><td><Badge value={t.status}/></td>{admin && <td><button className="button secondary compact-button" onClick={() => onRecharge(t)}>＋ Add Balance</button></td>}</tr>) : <tr><td colSpan={admin ? 7 : 6}><Empty message="Technicians with an active plan will appear here."/></td></tr>}</tbody></TableFrame><div className="table-footer">{data.length} technicians on an active plan</div></div> }

function Payments({ data = [], technicians = [], admin, query, setQuery, onExport, onRecharge }) { const sum = data.reduce((n, p) => n + Number(p.amount), 0); return <><div className="stat-grid small-stats"><div className="stat-card"><div className="stat-caption">Technician wallet balance<span className="stat-icon"><BadgeIndianRupee size={17}/></span></div><strong>{money(technicians.reduce((n, t) => n + Number(t.balance), 0))}</strong><small>Current combined balance</small></div><div className="stat-card"><div className="stat-caption">Recorded recharges<span className="stat-icon"><Activity size={17}/></span></div><strong>{data.length}</strong><small>Payment entries</small></div><div className="stat-card"><div className="stat-caption">Total payments<span className="stat-icon"><BriefcaseBusiness size={17}/></span></div><strong>{money(sum)}</strong><small>Across listed records</small></div></div><div className="panel table-panel"><PageToolbar title="Technician Payment History" count={data.length}><SearchBox value={query} onChange={setQuery} placeholder="Search technician or ID…"/><button className="button secondary compact-button" onClick={onExport}><ArrowDownToLine size={14}/> Export</button>{admin && <button className="button primary compact-button" onClick={() => onRecharge(null)}><Plus size={14}/> Add Balance</button>}</PageToolbar><TableFrame><thead><tr><th>Payment ID</th><th>Technician</th><th>Plan</th><th>Amount Added</th><th>Reference</th><th>Date</th></tr></thead><tbody>{data.length ? data.map(p => <tr key={p.id}><td><b className="id-text">{p.payment_id}</b></td><td><Person name={p.technician_name} sub={p.technician_id}/></td><td><span className={`plan-chip ${p.plan.toLowerCase()}`}>{displayStatus(p.plan)}</span></td><td><b>{money(p.amount)}</b></td><td>{p.reference || '—'}</td><td>{new Date(p.created_at).toLocaleDateString('en-IN')}</td></tr>) : <tr><td colSpan="6"><Empty message="Recharge history will appear after the first balance entry."/></td></tr>}</tbody></TableFrame></div></> }

function DailyActive({ data = [], query, setQuery, fromDate, setFromDate, toDate, setToDate, onExport }) { const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; return <div className="panel table-panel"><PageToolbar title="Technician Active Status" count={data.length}><SearchBox value={query} onChange={setQuery} placeholder="Technician ID, name, phone…"/><label className="date-filter">From <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)}/></label><label className="date-filter">To <input type="date" value={toDate} onChange={e => setToDate(e.target.value)}/></label><button className="button secondary compact-button" onClick={() => { setFromDate(today); setToDate(today) }}>Today</button><button className="button secondary compact-button" onClick={() => { setQuery(''); setFromDate(''); setToDate('') }}>All</button><button className="button secondary compact-button" onClick={onExport}><ArrowDownToLine size={14}/> Export Excel</button></PageToolbar><TableFrame><thead><tr><th>ID</th><th>Tech ID</th><th>Name</th><th>Phone</th><th>Status</th><th>Status Date</th><th>Submitted</th></tr></thead><tbody>{data.length ? data.map(r => <tr key={r.id}><td>{r.id}</td><td><b className="id-text">{r.technician_id}</b></td><td>{r.technician_name}</td><td>{r.phone}</td><td><Badge value={r.status}/></td><td>{date(r.status_date)}</td><td>{date(r.created_at)}</td></tr>) : <tr><td colSpan="7"><Empty message="Status submissions will appear here."/></td></tr>}</tbody></TableFrame></div> }

function Agreements({ data = [], query, setQuery }) { return <div className="panel table-panel"><PageToolbar title="Terms Acceptance Records" count={data.length}><SearchBox value={query} onChange={setQuery} placeholder="Search by Tech ID, name, phone"/></PageToolbar><TableFrame><thead><tr><th>ID</th><th>Tech ID</th><th>Name</th><th>Phone</th><th>City</th><th>Signature</th><th>Accepted</th><th>Date</th></tr></thead><tbody>{data.length ? data.map(x => <tr key={x.id}><td>{x.id}</td><td><b className="id-text">{x.technician_id}</b></td><td>{x.name}</td><td>{x.phone}</td><td>{x.city}</td><td>{x.signature || '—'}</td><td><Badge value="ACTIVE"/></td><td>{date(x.accepted_at)}</td></tr>) : <tr><td colSpan="8"><Empty message="Accepted technician agreements will appear here."/></td></tr>}</tbody></TableFrame></div> }

function Invoices({ data = [], query, setQuery, status, setStatus, onRow }) { return <div className="panel table-panel"><PageToolbar title="Customer Invoices" count={data.length}><SearchBox value={query} onChange={setQuery} placeholder="Search invoice, customer or phone"/><StatusSelect value={status} onChange={setStatus} options={['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'CANCELLED']}/></PageToolbar><TableFrame><thead><tr><th>Invoice ID</th><th>Customer</th><th>Service</th><th>Amount</th><th>Issue Date</th><th>Due Date</th><th>Status</th><th>Action</th></tr></thead><tbody>{data.length ? data.map(x => <tr key={x.id}><td><b className="id-text">{x.invoice_number}</b></td><td><Person name={x.customer_name} sub={x.phone}/></td><td>{x.service_name}</td><td><b>{money(x.amount)}</b></td><td>{date(x.issue_date)}</td><td>{date(x.due_date)}</td><td><Badge value={x.status}/></td><td><button className="icon-plain row-action" onClick={() => onRow('invoice', x)}><MoreHorizontal size={18}/></button></td></tr>) : <tr><td colSpan="8"><Empty message="Create an invoice to track customer charges."/></td></tr>}</tbody></TableFrame></div> }

function TeamUsers({ data = [], onNew, onEdit }) { return <div className="panel table-panel"><PageToolbar title="Workspace Users" count={data.length}><button className="button primary compact-button" onClick={onNew}><Plus size={14}/> Add Employee</button></PageToolbar><TableFrame><thead><tr><th>ID</th><th>Username</th><th>Name</th><th>Email</th><th>Role</th><th>Phone</th><th>Access</th><th>Action</th></tr></thead><tbody>{data.length ? data.map(u => <tr key={u.id}><td>{u.id}</td><td><b>{u.username}</b></td><td>{`${u.first_name || ''} ${u.last_name || ''}`.trim() || '—'}</td><td>{u.email || '—'}</td><td><Badge value={u.role}/></td><td>{u.phone || '—'}</td><td><Badge value={u.is_active ? 'ACTIVE' : 'INACTIVE'}/></td><td><button className="icon-plain row-action" onClick={() => onEdit('employee', u)}><MoreHorizontal size={18}/></button></td></tr>) : <tr><td colSpan="8"><Empty message="Add an employee to give them a separate sign-in."/></td></tr>}</tbody></TableFrame><div className="table-footer">Passwords are never displayed. Employee accounts can be deactivated without deleting their history.</div></div> }

function SettingsPage({ user, onSave, onPassword }) {
  const [profileError, setProfileError] = useState(''), [passwordError, setPasswordError] = useState(''), [saving, setSaving] = useState(false)
  return <div className="settings-grid"><form className="panel settings-panel" onSubmit={async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget)); setSaving(true); setProfileError(''); try { await onSave(d) } catch (err) { setProfileError(err.message) } finally { setSaving(false) } }}><div className="panel-title"><div><h2>Profile details</h2><p>Update contact information for your account.</p></div><UserCog size={18} className="muted-icon"/></div><div className="form-grid"><Field label="First name" name="first_name" defaultValue={user.first_name}/><Field label="Last name" name="last_name" defaultValue={user.last_name}/><Field label="Email" name="email" type="email" defaultValue={user.email}/><Field label="Phone" name="phone" defaultValue={user.phone}/></div>{profileError && <div className="form-error">{profileError}</div>}<button className="button primary" disabled={saving}>Save profile</button></form><form className="panel settings-panel" onSubmit={async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget)); setPasswordError(''); try { await onPassword({ current_password: d.current_password, new_password: d.new_password }) ; e.currentTarget.reset() } catch (err) { setPasswordError(err.message) } }}><div className="panel-title"><div><h2>Change password</h2><p>Choose a unique password with at least 12 characters.</p></div><ShieldCheck size={18} className="muted-icon"/></div><div className="form-grid one"><Field label="Current password" name="current_password" type="password" required/><Field label="New password" name="new_password" type="password" required minLength="12"/><Field label="Confirm new password" name="confirm_password" type="password" required minLength="12"/></div>{passwordError && <div className="form-error">{passwordError}</div>}<button className="button primary">Update password</button></form></div>
}
function Field({ label, name, type = 'text', required = false, defaultValue = '', minLength, placeholder, ...props }) { return <label className="form-field"><span>{label}{required && <i> *</i>}</span><input name={name} type={type} required={required} defaultValue={defaultValue || ''} minLength={minLength} placeholder={placeholder} {...props}/></label> }
function ServiceChoices({ services, selected = [] }) { return <div className="service-choice-list">{services.map(service => <label className="service-choice" key={service.id}><input type="checkbox" name="services" value={service.id} defaultChecked={selected.includes(service.id)}/><span><b>{service.name}</b><small>{service.description || 'No description provided.'}</small></span></label>)}</div> }
function CatalogSelect({ name, label, services, defaultValue }) { const [selected, setSelected] = useState(String(defaultValue || '')); const service = services.find(item => item.id === Number(selected)); return <label className="form-field"><span>{label}</span><select name={name} required value={selected} onChange={e => setSelected(e.target.value)}><option value="" disabled>Select a service</option>{services.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><small>{service?.description || 'Choose a service from the catalog.'}</small></label> }

function RecordModal({ modal, close, saved, tell }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [techs, setTechs] = useState([]), [bookings, setBookings] = useState([]), [services, setServices] = useState([])
  const { kind, record } = modal
  useEffect(() => {
    if (['technician', 'booking', 'invoice', 'collection'].includes(kind)) allRows('/services/').then(setServices).catch(() => {})
    if (kind === 'balance' || kind === 'assign') {
      const fetchTechs = () => rows('/technicians/').then(setTechs).catch(() => {})
      fetchTechs()
      if (kind === 'assign') { const timer = window.setInterval(fetchTechs, 5000); return () => window.clearInterval(timer) }
    }
    if (kind === 'invoice') rows('/bookings/').then(setBookings).catch(() => {})
  }, [kind])
  const submit = async e => {
    e.preventDefault(); const form = e.currentTarget, formData = new FormData(form); const value = Object.fromEntries(formData); setBusy(true); setError('')
    try {
      let path = '', method = record ? 'PATCH' : 'POST', body = value
      if (kind === 'technician') {
        path = record ? `/technicians/${record.id}/` : '/technicians/'
        body.services = formData.getAll('services').map(Number)
        body.team_members = Number(value.team_members || 1)
        body.agreement_accepted = Boolean(value.agreement_accepted)
        if (!body.password) delete body.password
      } else if (kind === 'booking') {
        path = record ? `/bookings/${record.id}/` : '/bookings/'
        body.service = Number(value.service); body.preferred_date = value.preferred_date; body.preferred_time = value.preferred_time
      } else if (kind === 'assign') {
        path = `/bookings/${record.id}/assign/`; method = 'POST'; body = { technician_id: value.technician_id || null, status: value.status }
      } else if (kind === 'balance') {
        path = '/balances/add/'; body = { technician: Number(value.technician), plan: value.plan, amount: Number(value.amount), reference: value.reference }
      } else if (kind === 'invoice') {
        path = record ? `/invoices/${record.id}/` : '/invoices/'; body.amount = Number(value.amount); body.service = Number(value.service); body.booking = value.booking ? Number(value.booking) : null; body.issue_date ||= new Date().toISOString().slice(0, 10)
      } else if (kind === 'service') {
        path = record ? `/services/${record.id}/` : '/services/'; if (value.is_active !== undefined) body.is_active = value.is_active === 'true'
      } else if (kind === 'collection') {
        path = record ? `/data-collection/${record.id}/` : '/data-collection/'; body.service = Number(value.service)
      } else if (kind === 'employee') {
        path = record ? `/team-users/${record.id}/` : '/team-users/'; body.role ||= 'OPERATOR'
        if (!body.password) delete body.password
        if (body.is_active !== undefined) body.is_active = body.is_active === 'true'
      }
      if (kind === 'technician' && !body.services.length) {
        setError('Select at least one service from the catalog.')
        return
      }
      await api(path, { method, body })
      await saved(record ? 'Changes saved.' : `${kind === 'balance' ? 'Balance added' : 'Record created'} successfully.`)
    } catch (err) { setError(err.message || 'Unable to save this record.') } finally { setBusy(false) }
  }
  const isEdit = !!record && ['technician', 'booking', 'invoice', 'employee', 'service', 'collection'].includes(kind)
  const selectedServiceIds = record?.services || []
  const legacyServiceOptions = selectedServiceIds.map((id, index) => ({ id, name: record?.service_names?.[index] || 'Existing service', description: 'Previously selected service.', is_active: false }))
  if (record?.service && !services.some(service => service.id === record.service)) legacyServiceOptions.push({ id: record.service, name: record.service_name || 'Existing service', description: record.service_description || 'Previously selected service.', is_active: false })
  const serviceOptions = [...services, ...legacyServiceOptions.filter(old => !services.some(service => service.id === old.id))].filter(service => service.is_active || service.id === record?.service || selectedServiceIds.includes(service.id))
  const deleteRecord = async () => {
    const prompt = kind === 'service' ? 'Deactivate this service? Existing records stay linked, and you can reactivate it later.' : kind === 'employee' ? 'Deactivate this employee account?' : 'Delete this record? This action cannot be undone.'
    if (!window.confirm(prompt)) return
    const path = { technician: `/technicians/${record.id}/`, booking: `/bookings/${record.id}/`, invoice: `/invoices/${record.id}/`, employee: `/team-users/${record.id}/`, service: `/services/${record.id}/`, collection: `/data-collection/${record.id}/` }[kind]
    try { await api(path, { method: 'DELETE' }); await saved(kind === 'employee' ? 'Employee access deactivated.' : kind === 'service' ? 'Service deactivated; existing records are unchanged.' : 'Record deleted.') }
    catch (err) { setError(err.message) }
  }
  const titles = { technician: isEdit ? 'Edit Technician' : 'Technician Registration', booking: isEdit ? 'Edit Customer Booking' : 'Create Customer Booking', assign: `Assign Technician · ${record?.booking_id}`, balance: 'Add Technician Balance', invoice: isEdit ? 'Edit Invoice' : 'Create Invoice', employee: isEdit ? 'Edit Employee' : 'Add Employee', service: isEdit ? 'Edit Service' : 'Add Service', collection: isEdit ? 'Edit Collected Entry' : 'Add Data Entry' }
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close() }}><form className="modal-card" onSubmit={submit}><div className="modal-head"><div><div className="overline">QUICK CARE SOLUTION</div><h2>{titles[kind]}</h2><p>{kind === 'assign' ? `${record?.customer_name} · ${record?.service_name}` : 'Enter the details below to continue.'}</p></div><button type="button" className="icon-button" onClick={close}><X size={17}/></button></div><div className="modal-body">
    {kind === 'technician' && <div className="form-grid"><Field label="Technician name" name="name" required defaultValue={record?.name}/><Field label="Phone number" name="phone" required defaultValue={record?.phone}/><Field label="Alternate number" name="alternate_number" defaultValue={record?.alternate_number}/><Field label="Working city" name="city" required defaultValue={record?.city}/><div className="form-field full"><span>Services</span><ServiceChoices services={serviceOptions} selected={selectedServiceIds}/>{!serviceOptions.length && <small>Add services in the admin Services tab before registering technicians.</small>}</div><Field label="Experience" name="experience" defaultValue={record?.experience}/><Field label="Team members" name="team_members" type="number" defaultValue={record?.team_members || 1}/><Field label="Area / address" name="area" defaultValue={record?.area}/>{!isEdit && <Field label="Technician account password" name="password" type="password" required minLength="12"/>}{isEdit && <label className="form-field"><span>Availability</span><select name="status" defaultValue={record.status}><option value="ACTIVE">Active</option><option value="PENDING">Pending</option><option value="INACTIVE">Inactive</option></select></label>}<Field label="Agreement signature" name="agreement_signature" defaultValue={record?.agreement_signature}/><label className="check-field"><input type="checkbox" name="agreement_accepted" value="true" defaultChecked={record?.agreement_accepted}/><span>Technician has accepted the service agreement</span></label></div>}
    {kind === 'booking' && <div className="form-grid"><Field label="Customer name" name="customer_name" required defaultValue={record?.customer_name}/><Field label="Phone number" name="phone" required defaultValue={record?.phone}/><Field label="City" name="city" required defaultValue={record?.city}/><Field label="Area / address" name="area" required defaultValue={record?.area}/><CatalogSelect name="service" label="Service" services={serviceOptions} defaultValue={record?.service}/><Field label="Preferred date" name="preferred_date" type="date" required defaultValue={record?.preferred_date}/><Field label="Preferred time" name="preferred_time" type="time" required defaultValue={record?.preferred_time}/>{isEdit && <label className="form-field"><span>Status</span><select name="status" defaultValue={record.status}>{['PENDING', 'ASSIGNED', 'COMPLETED', 'CANCELLED'].map(s => <option value={s} key={s}>{displayStatus(s)}</option>)}</select></label>}<label className="form-field full"><span>Notes</span><textarea name="notes" defaultValue={record?.notes}/></label></div>}
    {kind === 'assign' && <div className="form-grid"><label className="form-field full"><span>Assign technician</span><select name="technician_id" defaultValue={record?.technician_id || ''}><option value="">Unassign technician</option>{techs.filter(t => t.status === 'ACTIVE').map(t => <option key={t.id} value={t.technician_id}>{t.technician_id} · {t.name} — {t.city}</option>)}</select><small>Only active technicians are available to assign.</small></label><label className="form-field full"><span>Booking status</span><select name="status" defaultValue={record?.status || 'PENDING'}>{['PENDING', 'ASSIGNED', 'COMPLETED', 'CANCELLED'].map(s => <option key={s} value={s}>{displayStatus(s)}</option>)}</select></label><div className="assign-summary"><span>Preferred appointment</span><b>{date(record?.preferred_date)} · {time(record?.preferred_time)}</b><span>Customer location</span><b>{record?.city}, {record?.area}</b></div></div>}
    {kind === 'balance' && <div className="form-grid"><label className="form-field full"><span>Technician</span><select name="technician" required defaultValue={record?.id || ''}><option value="" disabled>Select technician</option>{techs.map(t => <option key={t.id} value={t.id}>{t.technician_id} · {t.name} · {t.city}</option>)}</select></label><label className="form-field"><span>Plan</span><select name="plan" defaultValue="SILVER"><option value="SILVER">Silver</option><option value="GOLD">Gold</option></select></label><Field label="Amount (₹)" name="amount" type="number" min="1" required placeholder="Enter amount"/><Field label="Payment reference" name="reference" placeholder="Receipt / transaction ID"/><p className="form-hint full">This recharge increases the technician’s wallet balance and creates a payment history record.</p></div>}
    {kind === 'invoice' && <div className="form-grid"><Field label="Customer name" name="customer_name" required defaultValue={record?.customer_name}/><Field label="Phone number" name="phone" defaultValue={record?.phone}/><CatalogSelect name="service" label="Service" services={serviceOptions} defaultValue={record?.service}/><Field label="Amount (₹)" name="amount" type="number" min="0" required defaultValue={record?.amount}/><label className="form-field"><span>Related booking</span><select name="booking" defaultValue={record?.booking || ''}><option value="">No linked booking</option>{bookings.map(b => <option key={b.id} value={b.id}>{b.booking_id} · {b.customer_name}</option>)}</select></label><label className="form-field"><span>Status</span><select name="status" defaultValue={record?.status || 'DRAFT'}>{['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'CANCELLED'].map(s => <option value={s} key={s}>{displayStatus(s)}</option>)}</select></label><Field label="Issue date" name="issue_date" type="date" defaultValue={record?.issue_date}/><Field label="Due date" name="due_date" type="date" defaultValue={record?.due_date}/></div>}
    {kind === 'service' && <div className="form-grid"><Field label="Service name" name="name" required defaultValue={record?.name} placeholder="e.g. Air conditioner repair"/><label className="form-field full"><span>Description</span><textarea name="description" rows="4" required defaultValue={record?.description} placeholder="Describe what this service covers"/></label>{isEdit && <label className="form-field full"><span>Status</span><select name="is_active" defaultValue={String(record.is_active)}><option value="true">Active — available in forms</option><option value="false">Inactive — hidden from new forms</option></select></label>}</div>}
    {kind === 'collection' && <div className="form-grid"><Field label="Name" name="name" required defaultValue={record?.name} placeholder="Enter full name"/><Field label="City" name="city" required defaultValue={record?.city} placeholder="Enter city"/><CatalogSelect name="service" label="Service" services={serviceOptions} defaultValue={record?.service}/><Field label="Contact" name="contact" type="tel" required defaultValue={record?.contact} placeholder="Enter phone or contact number"/></div>}
    {kind === 'employee' && <div className="form-grid"><Field label="Username" name="username" required defaultValue={record?.username}/><label className="form-field"><span>Role</span><select name="role" defaultValue={record?.role || 'OPERATOR'}><option value="OPERATOR">Operator</option><option value="ADMIN">Administrator</option></select></label><Field label="First name" name="first_name" defaultValue={record?.first_name}/><Field label="Last name" name="last_name" defaultValue={record?.last_name}/><Field label="Email" name="email" type="email" defaultValue={record?.email}/><Field label="Phone" name="phone" defaultValue={record?.phone}/>{!isEdit && <Field label="Temporary password (12+ characters)" name="password" type="password" required minLength="12"/>}{isEdit && <><label className="form-field"><span>Account access</span><select name="is_active" defaultValue={String(record.is_active)}><option value="true">Active</option><option value="false">Deactivated</option></select></label><Field label="Set a new password (optional)" name="password" type="password" minLength="12"/></>}<p className="form-hint full">Passwords are stored using Django’s password hashing and are never shown after creation.</p></div>}
    {error && <div className="form-error">{error}</div>}</div><div className="modal-actions">{isEdit && <button type="button" className="button danger" onClick={deleteRecord}>Delete</button>}<button type="button" className="button secondary" onClick={close}>Cancel</button><button disabled={busy} className="button primary">{busy ? 'Saving…' : kind === 'assign' ? 'Save Assignment' : isEdit ? 'Save Changes' : kind === 'balance' ? 'Add Balance' : 'Save Record'}</button></div></form></div>
}

export default function App() { return window.location.pathname.startsWith('/tech-portal') ? <TechnicianPortal/> : <StaffApp/> }
