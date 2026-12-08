import { useEffect, useMemo, useState } from 'react'
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, BookOpen, Check, ChevronDown,
  ChevronRight, CircleHelp, Clock3, Coffee, Compass, Feather, Flag, Flower2, Heart, HeartHandshake,
  Home, KeyRound, LifeBuoy, LogOut, Menu, MessageCircle, MoreHorizontal, Pause, Play, Plus, Search,
  Send, Shield, ShieldCheck, Smile, Sparkles, Sprout, Sun, Timer, Wind, X, Zap,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'

type Page = 'home' | 'companion' | 'community' | 'checkin' | 'selfcare' | 'support' | 'admin'
type Mood = 'Happy' | 'Calm' | 'Neutral' | 'Stressed' | 'Anxious' | 'Sad' | 'Overwhelmed'
type Post = { id: number; author: string; category: string; time: string; text: string; likes: number; comments: string[]; reported?: boolean }
type MoodEntry = { mood: Mood; date: string; note: string }
type Message = { role: 'user' | 'assistant'; text: string }
type RoomMessage = { id: number; author: string; text: string; created_at?: string; reported?: boolean }
type AppUser = { nickname: string; publicAlias?: string; token?: string; role?: string }
const initialMessage: Message = { role: 'assistant', text: 'Hi, I’m Mira. I’m glad you’re here. What’s on your mind today?' }

const API = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:8000' : '')).trim().replace(/\/+$/, '')
const moods: { name: Mood; face: string; color: string }[] = [
  { name: 'Happy', face: '☺', color: '#f5cb70' }, { name: 'Calm', face: '☻', color: '#8ecbb8' },
  { name: 'Neutral', face: '◉', color: '#aeb8d3' }, { name: 'Stressed', face: '◔', color: '#e6a184' },
  { name: 'Anxious', face: '◌', color: '#b7a3d8' }, { name: 'Sad', face: '☹', color: '#8eacd4' },
  { name: 'Overwhelmed', face: '◕', color: '#d994a9' },
]
const seedPosts: Post[] = [
  { id: 1, author: 'Student_2841', category: 'Academic Stress', time: '12 min ago', text: 'Finals are coming up and I feel like I have to know everything at once. Trying to take it one chapter at a time today. Anyone else in the same boat?', likes: 18, comments: ['One chapter at a time is a great plan. You’ve got this 🌱', 'Same here — starting small helped me too.'] },
  { id: 2, author: 'Student_7193', category: 'Loneliness', time: '1 hr ago', text: 'I moved to campus this semester and it’s been harder to find my people than I expected. Just sharing in case someone else feels this way too.', likes: 12, comments: ['You’re not alone in this. Settling in takes time 💛'] },
  { id: 3, author: 'Student_6052', category: 'Motivation', time: '3 hrs ago', text: 'A reminder for anyone who needs it: resting is productive, too. Took a proper lunch break for the first time this week and feel a little more human.', likes: 26, comments: ['Needed this today, thank you!'] },
]
const seedEntries: MoodEntry[] = []
const navItems: { id: Page; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Your space', icon: Home }, { id: 'companion', label: 'Talk to Mira', icon: Sparkles },
  { id: 'community', label: 'Peer community', icon: HeartHandshake }, { id: 'checkin', label: 'Mood check-in', icon: Activity },
  { id: 'selfcare', label: 'Self-care zone', icon: Flower2 }, { id: 'support', label: 'Get support', icon: LifeBuoy },
]
const pageTitles: Record<Page, string> = {
  home: 'Your space', companion: 'Talk to Mira', community: 'Peer community', checkin: 'Mood check-in',
  selfcare: 'Self-care zone', support: 'Get support', admin: 'Community care',
}
const resourceCards = [
  { icon: Wind, tag: '2 MIN · RESET', title: 'Box breathing', desc: 'A little room to breathe when everything feels like a lot.', color: 'mint' },
  { icon: BookOpen, tag: '5 MIN · REFLECT', title: 'A softer journal', desc: 'Unpack what’s on your mind, one gentle prompt at a time.', color: 'lilac' },
  { icon: Coffee, tag: '10 MIN · RECHARGE', title: 'The mindful break', desc: 'Step away from your screen and come back a little lighter.', color: 'peach' },
]

function readStored<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback } catch { return fallback }
}
function store<T>(key: string, value: T) { localStorage.setItem(key, JSON.stringify(value)) }
function privateKey(kind: string, user: AppUser | null) { return `mb_${kind}_${user?.publicAlias || 'guest'}` }
function todayKey() { return new Date().toISOString().slice(0, 10) }
function crisisDetected(value: string) {
  return /\b(kill myself|suicid\w*|self[- ]?harm|hurt myself|end my life|end it all|don.t want to live|want to die|can.t go on|immediate danger|not safe)\b/i.test(value)
}
function hasContactInfo(value: string) {
  return /(?:\b[\w.+-]+@[\w-]+\.[\w.-]+\b|(?:\+?\d[\d\s().-]{7,}\d)|(?:instagram|snapchat|whatsapp|telegram)\s*(?:id|handle|me)?\s*[:@]?\s*[\w.-]+)/i.test(value)
}
function relativeDay(date: string) {
  return new Date(date + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short' })
}

export default function App() {
  const [page, setPage] = useState<Page>('home')
  const [mobileNav, setMobileNav] = useState(false)
  const [user, setUser] = useState<AppUser | null>(() => readStored('mb_user', null))
  const [showAuth, setShowAuth] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register')
  const [notice, setNotice] = useState('')
  const [entries, setEntries] = useState<MoodEntry[]>(() => readStored(privateKey('moods', user), seedEntries))
  const [posts, setPosts] = useState<Post[]>(() => readStored('mb_posts', seedPosts))
  const [selectedMood, setSelectedMood] = useState<Mood | null>(null)
  const [journal, setJournal] = useState('')
  const [filter, setFilter] = useState('All stories')
  const [search, setSearch] = useState('')
  const [composer, setComposer] = useState(false)
  const [postText, setPostText] = useState('')
  const [postCategory, setPostCategory] = useState('General Support')
  const [commentDraft, setCommentDraft] = useState<Record<number, string>>({})
  const [rememberChat, setRememberChat] = useState(() => readStored(privateKey('remember', user), false))
  const [messages, setMessages] = useState<Message[]>(() => readStored(privateKey('remember', user), false) ? readStored(privateKey('chat', user), [initialMessage]) : [initialMessage])
  const [chatText, setChatText] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const [crisisOpen, setCrisisOpen] = useState(false)
  const [breathing, setBreathing] = useState(false)
  const [breathPhase, setBreathPhase] = useState('Ready when you are')
  const [seconds, setSeconds] = useState(0)
  const [focusMinutes, setFocusMinutes] = useState(25)
  const [focusRunning, setFocusRunning] = useState(false)
  const [stress, setStress] = useState('')
  const [apiOnline, setApiOnline] = useState<boolean | null>(null)
  const [adminTab, setAdminTab] = useState('Reports')

  useEffect(() => {
    if (!API) {
      setApiOnline(false)
      return
    }
    fetch(`${API}/health`).then(r => {
      setApiOnline(r.ok)
      if (r.ok) {
        fetch(`${API}/community/posts`).then(response => response.ok ? response.json() as Promise<Post[]> : []).then(serverPosts => {
          if (serverPosts.length) setPosts(serverPosts)
        }).catch(() => undefined)
      }
    }).catch(() => setApiOnline(false))
  }, [])
  useEffect(() => { store(privateKey('moods', user), entries) }, [entries, user?.publicAlias])
  useEffect(() => { store('mb_posts', posts) }, [posts])
  useEffect(() => { store('mb_user', user) }, [user])
  useEffect(() => {
    store(privateKey('remember', user), rememberChat)
    if (rememberChat) store(privateKey('chat', user), messages)
    else localStorage.removeItem(privateKey('chat', user))
  }, [messages, rememberChat, user?.publicAlias])
  useEffect(() => {
    if (!user?.token || !apiOnline) return
    fetch(`${API}/moods`, { headers: { Authorization: `Bearer ${user.token}` } })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load private check-ins.')
        return response.json() as Promise<{ mood: Mood; entry_date: string; note: string }[]>
      })
      .then(remoteEntries => {
        setEntries(remoteEntries.map(entry => ({ mood: entry.mood, date: entry.entry_date, note: entry.note })).sort((a, b) => a.date.localeCompare(b.date)))
      })
      .catch(() => notify('Your saved check-ins could not be synced. They remain available on this device.'))
  }, [user?.token, apiOnline])
  useEffect(() => {
    if (!breathing) return
    const timer = window.setInterval(() => setSeconds(s => s + 1), 1000)
    return () => window.clearInterval(timer)
  }, [breathing])
  useEffect(() => {
    if (!breathing) return
    const phase = seconds % 16
    setBreathPhase(phase < 4 ? 'Breathe in' : phase < 8 ? 'Hold gently' : phase < 12 ? 'Breathe out' : 'Rest')
  }, [seconds, breathing])
  useEffect(() => {
    if (!focusRunning) return
    const timer = window.setInterval(() => setFocusMinutes(m => {
      if (m <= 0) { setFocusRunning(false); setNotice('Focus session complete — lovely work showing up for yourself.'); return 0 }
      return m - 1
    }), 60000)
    return () => window.clearInterval(timer)
  }, [focusRunning])

  const latestMood = entries.length ? entries[entries.length - 1].mood : null
  const todayEntry = entries.find(entry => entry.date === todayKey())
  const chartData = useMemo(() => {
    const lastSeven = entries.slice(-7)
    const scores: Record<Mood, number> = { Happy: 5, Calm: 4, Neutral: 3, Stressed: 2, Anxious: 2, Sad: 1, Overwhelmed: 1 }
    return lastSeven.map(item => ({ day: relativeDay(item.date), mood: scores[item.mood], label: item.mood }))
  }, [entries])
  const filteredPosts = posts.filter(post => (filter === 'All stories' || post.category === filter) && `${post.text} ${post.category} ${post.author}`.toLowerCase().includes(search.toLowerCase()))

  function navigate(next: Page) { setPage(next); setMobileNav(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  function notify(message: string) { setNotice(message); window.setTimeout(() => setNotice(''), 3500) }
  function startGuest() {
    const alias = `Student_${Math.floor(1000 + Math.random() * 8999)}`
    setEntries(readStored('mb_moods_guest', seedEntries))
    setMessages([initialMessage]); setRememberChat(false)
    setUser({ nickname: alias, publicAlias: alias }); setShowAuth(false)
    notify('You’re in as a private guest. Welcome to your space.')
  }
  function logout() {
    setEntries(readStored('mb_moods_guest', seedEntries))
    setMessages([initialMessage]); setRememberChat(false)
    setUser(null); setPage('home'); notify('You’ve signed out safely.')
  }
  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const nickname = String(data.get('nickname') || `Student_${Math.floor(1000 + Math.random() * 8999)}`)
    const email = String(data.get('email') || '')
    const password = String(data.get('password') || '')
    const moderatorInviteCode = String(data.get('moderator_invite_code') || '')
    if (password.length < 8) { notify('Please use a password with at least 8 characters.'); return }
    if (apiOnline) {
      try {
        const response = await fetch(`${API}/auth/${authMode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, nickname, moderator_invite_code: moderatorInviteCode }) })
        if (!response.ok) { const result = await response.json(); throw new Error(result.detail || 'Could not sign in.') }
        const result = await response.json()
        const nextUser = { nickname: result.nickname, publicAlias: result.public_alias, token: result.access_token, role: result.role }
        const restoreChat = readStored(privateKey('remember', nextUser), false)
        setEntries(readStored(privateKey('moods', nextUser), []))
        setMessages(restoreChat ? readStored(privateKey('chat', nextUser), [initialMessage]) : [initialMessage])
        setRememberChat(restoreChat)
        setUser(nextUser)
        setShowAuth(false); notify(authMode === 'login' ? 'Welcome back.' : 'Your private account is ready.')
        return
      } catch (error) { notify(error instanceof Error ? error.message : 'Sign-in failed.'); return }
    }
    const alias = `Student_${Math.floor(1000 + Math.random() * 8999)}`
    const nextUser = { nickname: nickname || alias, publicAlias: alias }
    const restoreChat = readStored(privateKey('remember', nextUser), false)
    setEntries(readStored(privateKey('moods', nextUser), []))
    setMessages(restoreChat ? readStored(privateKey('chat', nextUser), [initialMessage]) : [initialMessage])
    setRememberChat(restoreChat)
    setUser(nextUser)
    setShowAuth(false); notify('Demo mode: your session is saved on this device.')
  }
  async function saveMood() {
    if (!selectedMood) { notify('Choose the feeling that fits best.'); return }
    const entry = { mood: selectedMood, date: todayKey(), note: journal }
    setEntries(current => [...current.filter(item => item.date !== entry.date), entry].sort((a, b) => a.date.localeCompare(b.date)))
    setSelectedMood(null); setJournal('')
    if (apiOnline && user?.token) {
      try {
        const response = await fetch(`${API}/moods`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` }, body: JSON.stringify({ mood: entry.mood, note: entry.note, entry_date: entry.date }) })
        if (!response.ok) throw new Error('Your check-in could not sync with your account.')
        notify('Check-in saved privately to your account.')
        return
      } catch {
        notify('Saved on this device. Account sync is unavailable right now.')
        return
      }
    }
    notify('Check-in saved privately on this device.')
  }
  async function createPost() {
    if (!postText.trim()) return
    if (hasContactInfo(postText)) { notify('For everyone’s privacy, please remove contact details before sharing.'); return }
    if (apiOnline) {
      try {
        const response = await fetch(`${API}/community/posts`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(user?.token ? { Authorization: `Bearer ${user.token}` } : {}) }, body: JSON.stringify({ text: postText, category: postCategory, author: user?.publicAlias || `Student_${Math.floor(1000 + Math.random() * 8999)}` }) })
        if (!response.ok) { const result = await response.json(); throw new Error(result.detail || 'Could not share your post.') }
        const savedPost = await response.json() as Post
        setPosts(current => [savedPost, ...current.filter(post => post.id !== savedPost.id)])
        setPostText(''); setComposer(false); notify('Your story has been shared anonymously.')
        return
      } catch (error) { notify(error instanceof Error ? error.message : 'Could not share your post.'); return }
    }
    setPosts(current => [{ id: Date.now(), author: user?.publicAlias || `Student_${Math.floor(1000 + Math.random() * 8999)}`, category: postCategory, time: 'Just now', text: postText.trim(), likes: 0, comments: [] }, ...current])
    setPostText(''); setComposer(false); notify('Your story has been shared anonymously.')
  }
  async function reactToPost(id: number) {
    setPosts(current => current.map(post => post.id === id ? { ...post, likes: post.likes + 1 } : post))
    if (apiOnline) {
      try {
        const response = await fetch(`${API}/community/posts/${id}/react`, { method: 'POST' })
        if (!response.ok) throw new Error()
      } catch { notify('Your reaction could not be saved right now.') }
    }
  }
  async function addComment(id: number) {
    const text = (commentDraft[id] || '').trim()
    if (!text) return
    if (hasContactInfo(text)) { notify('Please keep personal contact details out of the community.'); return }
    if (apiOnline) {
      try {
        const response = await fetch(`${API}/community/posts/${id}/comments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })
        if (!response.ok) { const result = await response.json(); throw new Error(result.detail || 'Your reply could not be added.') }
      } catch (error) { notify(error instanceof Error ? error.message : 'Your reply could not be added.'); return }
    }
    setPosts(current => current.map(post => post.id === id ? { ...post, comments: [...post.comments, text] } : post))
    setCommentDraft(current => ({ ...current, [id]: '' }))
    notify('Your supportive reply was added.')
  }
  async function reportPost(id: number) {
    if (apiOnline) {
      try {
        const response = await fetch(`${API}/community/posts/${id}/report`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'Community member report' }) })
        if (!response.ok) { const result = await response.json(); throw new Error(result.detail || 'This report could not be submitted.') }
      } catch (error) { notify(error instanceof Error ? error.message : 'This report could not be submitted.'); return }
    }
    setPosts(current => current.map(post => post.id === id ? { ...post, reported: true } : post))
    notify('Thanks for looking out for the community. A moderator will review this.')
  }
  async function sharePost(post: Post) {
    try {
      await navigator.clipboard.writeText(post.text)
      notify('Post text copied to your clipboard.')
    } catch { notify('Clipboard access is unavailable in this browser.') }
  }
  function sendMessage(text = chatText) {
    const value = text.trim()
    if (!value || chatLoading) return
    setMessages(current => [...current, { role: 'user', text: value }]); setChatText('')
    if (crisisDetected(value)) { setCrisisOpen(true); setMessages(current => [...current, { role: 'assistant', text: 'I’m really glad you told me. This sounds urgent, so let’s focus on connecting you with a real person who can help right now.' }]); return }
    const fallbackReply = () => {
      const lower = value.toLowerCase()
      let reply = 'Thank you for sharing that with me. It sounds like there’s a lot on your mind. What feels like the smallest thing that might help in this moment?'
      if (lower.includes('exam') || lower.includes('stud') || lower.includes('deadline')) reply = 'That pressure can feel really heavy. You don’t have to solve everything at once. Would it help to choose one tiny task for the next 10 minutes, then take a proper break?'
      else if (lower.includes('anx') || lower.includes('panic') || lower.includes('stress')) reply = 'I’m sorry this feels difficult right now. If you like, try placing both feet on the floor and naming five things you can see. We can take this one moment at a time.'
      else if (lower.includes('lonely') || lower.includes('alone')) reply = 'Feeling alone can be hard, and you deserve connection. Is there someone you trust you could send a simple “thinking of you” message to today?'
      setMessages(current => [...current, { role: 'assistant', text: reply }])
    }
    if (!API || apiOnline === false) {
      fallbackReply()
      return
    }
    setChatLoading(true)
    const contextualMessages = [...messages, { role: 'user' as const, text: value }]
    fetch(`${API}/ai/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(user?.token ? { Authorization: `Bearer ${user.token}` } : {}) }, body: JSON.stringify({ messages: contextualMessages.map(message => ({ role: message.role, content: message.text })), remember: rememberChat }) })
      .then(async response => {
        if (!response.ok) throw new Error('AI endpoint unavailable')
        return response.json()
      })
      .then(result => {
        if (result.crisis) setCrisisOpen(true)
        setMessages(current => [...current, { role: 'assistant', text: result.reply }])
      })
      .catch(fallbackReply)
      .finally(() => setChatLoading(false))
  }

  const modal = showAuth && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setShowAuth(false) }}>
    <div className="auth-modal">
      <button className="icon-btn modal-close" aria-label="Close dialog" onClick={() => setShowAuth(false)}><X size={18} /></button>
      <div className="brand-mark small"><Sprout size={19} /></div>
      <h2>{authMode === 'register' ? 'A space that’s yours.' : 'Welcome back.'}</h2>
      <p className="muted">{authMode === 'register' ? 'Create a private account, or just come in as a guest.' : 'Pick up right where you left off.'}</p>
      <form className="auth-form" onSubmit={submitAuth}>
        {authMode === 'register' && <label>Nickname <input name="nickname" placeholder="How should we call you? (optional)" maxLength={24} /></label>}
        {authMode === 'register' && <label>Moderator invitation code <span className="optional-label">Optional · leave blank for student access</span><input name="moderator_invite_code" type="password" placeholder="Only provided by your administrator" maxLength={128} /></label>}
        <label>Email <input name="email" type="email" placeholder="you@college.edu" required /></label>
        <label>Password <input name="password" type="password" placeholder="At least 8 characters" minLength={8} required /></label>
        <button className="button primary wide" type="submit">{authMode === 'register' ? 'Create a private account' : 'Sign in'} <ArrowRight size={16} /></button>
      </form>
      <button className="text-button guest-link" onClick={startGuest}>Continue as a guest <ArrowRight size={14} /></button>
      <div className="auth-switch">{authMode === 'register' ? 'Already have a space?' : 'New to MindBridge?'} <button onClick={() => setAuthMode(authMode === 'register' ? 'login' : 'register')}>{authMode === 'register' ? 'Sign in' : 'Create an account'}</button></div>
      <p className="privacy-note"><ShieldCheck size={14} /> Your identity is never shown in the community.</p>
    </div>
  </div>

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
      <a className="brand" href="#" onClick={event => { event.preventDefault(); navigate('home') }}>
        <span className="brand-mark"><Sprout size={21} strokeWidth={2.2} /></span><span className="brand-name">mind<span>bridge</span></span>
      </a>
      <div className="sidebar-label">YOUR SPACE</div>
      <nav className="side-nav">
        {navItems.map(item => <button key={item.id} className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => navigate(item.id)}><item.icon size={18} strokeWidth={1.8} /><span>{item.label}</span>{item.id === 'companion' && <span className="nav-pulse" />}</button>)}
      </nav>
      {user?.role === 'moderator' && <button className={`nav-item ${page === 'admin' ? 'active' : ''}`} onClick={() => navigate('admin')}><ShieldCheck size={18} /><span>Moderator dashboard</span></button>}
      <div className="sidebar-divider" />
      <div className="sidebar-label">A LITTLE EXTRA</div>
      <button className="nav-item" onClick={() => { navigate('selfcare'); setStress('exam') }}><Zap size={18} /><span>Exam stress mode</span></button>
      <button className="nav-item" onClick={() => navigate('community')}><MessageCircle size={18} /><span>Listening rooms</span><span className="new-tag">NEW</span></button>
      <div className="sidebar-bottom">
        <button className="crisis-mini" onClick={() => setCrisisOpen(true)}><span className="crisis-mini-icon"><Heart size={16} /></span><span><b>Need urgent support?</b><small>You don’t have to face it alone.</small></span><ChevronRight size={16} /></button>
        <div className="sidebar-user">
          <div className="avatar">{user ? user.nickname.slice(-2) : 'G'}</div>
          <div className="user-copy"><b>{user?.nickname || 'Guest space'}</b><small>{user ? 'Your private space' : 'Browsing privately'}</small></div>
          <button className="icon-btn user-menu" aria-label={user ? 'Sign out' : 'Sign in'} onClick={() => user ? logout() : setShowAuth(true)}>{user ? <LogOut size={17} /> : <KeyRound size={17} />}</button>
        </div>
      </div>
    </aside>
    {mobileNav && <div className="nav-scrim" onClick={() => setMobileNav(false)} />}
    <main className="main-area">
      <header className="topbar">
        <button className="icon-btn mobile-menu" aria-label="Open menu" onClick={() => setMobileNav(true)}><Menu size={21} /></button>
        <div className="breadcrumb">MindBridge <ChevronRight size={14} /> <b>{pageTitles[page]}</b></div>
        <div className="topbar-right">
          <span className={`demo-pill ${apiOnline ? 'connected' : ''}`}><span />{apiOnline ? 'Connected' : 'Demo mode'}</span>
          <button className="icon-btn notification-btn" aria-label="Notifications" onClick={() => notify('You’re all caught up. Take a gentle breath.') }><Bell size={18} /><i /></button>
          <button className="top-avatar" onClick={() => user ? logout() : setShowAuth(true)} aria-label={user ? 'Sign out' : 'Sign in'}>{user ? user.nickname.slice(-2) : 'G'}</button>
        </div>
      </header>
      <div className="page-content">
        {page === 'home' && <Dashboard user={user} entries={entries} chartData={chartData} latestMood={latestMood} todayEntry={todayEntry} onNavigate={navigate} onCheckin={mood => { setSelectedMood(mood); navigate('checkin') }} onGetStarted={() => { setAuthMode('register'); setShowAuth(true) }} />}
        {page === 'companion' && <Companion messages={messages} setMessages={setMessages} text={chatText} setText={setChatText} loading={chatLoading} sendMessage={sendMessage} remember={rememberChat} setRemember={setRememberChat} openCrisis={() => setCrisisOpen(true)} />}
        {page === 'community' && <Community posts={filteredPosts} allPosts={posts} filter={filter} setFilter={setFilter} search={search} setSearch={setSearch} composer={composer} setComposer={setComposer} text={postText} setText={setPostText} category={postCategory} setCategory={setPostCategory} createPost={createPost} react={reactToPost} report={reportPost} share={sharePost} commentDraft={commentDraft} setCommentDraft={setCommentDraft} addComment={addComment} notify={notify} apiOnline={apiOnline} alias={user?.publicAlias} />}
        {page === 'checkin' && <Checkin entries={entries} selected={selectedMood} setSelected={setSelectedMood} journal={journal} setJournal={setJournal} save={saveMood} todayEntry={todayEntry} />}
        {page === 'selfcare' && <SelfCare breathing={breathing} setBreathing={setBreathing} phase={breathPhase} seconds={seconds} stress={stress} setStress={setStress} focusMinutes={focusMinutes} setFocusMinutes={setFocusMinutes} focusRunning={focusRunning} setFocusRunning={setFocusRunning} notify={notify} onSupport={() => navigate('support')} apiOnline={apiOnline} />}
        {page === 'support' && <Support openCrisis={() => setCrisisOpen(true)} />}
        {page === 'admin' && <Admin posts={posts} setPosts={setPosts} tab={adminTab} setTab={setAdminTab} notify={notify} user={user} apiOnline={apiOnline} />}
        <footer className="page-footer"><span>Made with care for the days that feel like a lot.</span><span><Shield size={13} /> Your space stays yours <span className="footer-dot">·</span> <button onClick={() => navigate('support')}>Support & safety</button></span></footer>
      </div>
    </main>
    {modal}
    {crisisOpen && <CrisisModal close={() => setCrisisOpen(false)} />}
    {notice && <div className="toast"><span className="toast-check"><Check size={15} /></span>{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notification"><X size={15} /></button></div>}
  </div>
}

function Dashboard({ user, entries, chartData, latestMood, todayEntry, onNavigate, onCheckin, onGetStarted }: {
  user: { nickname: string } | null; entries: MoodEntry[]; chartData: { day: string; mood: number; label: string }[]; latestMood: Mood | null; todayEntry?: MoodEntry;
  onNavigate: (page: Page) => void; onCheckin: (mood: Mood) => void; onGetStarted: () => void
}) {
  const name = user?.nickname ? user.nickname.replace(/Student_\d+/, 'friend') : 'friend'
  const recommendation = latestMood === 'Stressed' || latestMood === 'Overwhelmed' || latestMood === 'Anxious' ? 'A two-minute breathing reset' : latestMood === 'Sad' ? 'A softer journal prompt' : 'A mindful study break'
  return <div className="dashboard page-enter">
    <section className="welcome-row">
      <div><div className="eyebrow"><span className="eyebrow-dot" /> {new Date().toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</div><h1>A little space for you, <span>{name}.</span></h1><p className="welcome-sub">However you’re arriving today, you belong here.</p></div>
      <div className="weather-note"><span className="weather-sun"><Sun size={21} /></span><span><b>Make room for how you feel.</b><small>There’s no right way to have a day.</small></span><Flower2 size={26} className="weather-flower" /></div>
    </section>

    <section className="hero-grid">
      <div className="hero-card">
        <div className="hero-copy"><span className="hero-kicker"><Sparkles size={14} /> YOUR WELLNESS COMPANION</span><h2>Your mind matters.<br />Your support <em>starts here.</em></h2><p>Mira’s here to listen, help you find a next step, or simply sit with what’s on your mind.</p>{user ? <button className="button hero-button" onClick={() => onNavigate('companion')}>Talk to Mira <ArrowRight size={16} /></button> : <div className="hero-actions"><button className="button hero-button" onClick={onGetStarted}>Get started <ArrowRight size={16} /></button><button className="hero-support" onClick={() => onNavigate('support')}>Explore support</button></div>}<div className="hero-disclaimer"><ShieldCheck size={13} /> A supportive space, not a replacement for professional care.</div></div>
        <div className="hero-art" aria-hidden="true"><div className="art-glow" /><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><div className="art-leaf leaf-a">✳</div><div className="art-leaf leaf-b">✦</div><div className="art-blob"><span className="blob-eye eye-left" /><span className="blob-eye eye-right" /><span className="blob-smile" /><i className="blob-cheek cheek-left" /><i className="blob-cheek cheek-right" /><div className="blob-sprout">⌁</div></div><div className="floating-note note-top"><span>✦</span> one breath at a time</div><div className="floating-note note-bottom"><Heart size={13} fill="currentColor" /> glad you’re here</div></div>
        <div className="hero-decoration">✳</div>
      </div>
      <div className="check-card">
        <div className="card-title-row"><div><span className="section-eyebrow">A GENTLE CHECK-IN</span><h3>How are you, really?</h3></div><button className="circle-arrow" onClick={() => onNavigate('checkin')} aria-label="Open mood check-in"><ArrowUpRight size={17} /></button></div>
        {todayEntry ? <div className="already-checked"><span className="mood-face today-face" style={{ background: moods.find(m => m.name === todayEntry.mood)?.color }}>{moods.find(m => m.name === todayEntry.mood)?.face}</span><div><b>You checked in as {todayEntry.mood.toLowerCase()}.</b><p>Thank you for showing up for yourself.</p></div><button className="text-link" onClick={() => onNavigate('checkin')}>View <ArrowRight size={13} /></button></div> : <><p className="check-prompt">No pressure to put it into words. Just pick what feels closest.</p><div className="mood-picker">{moods.slice(0, 6).map(m => <button key={m.name} className="mood-choice" title={m.name} onClick={() => onCheckin(m.name)}><span style={{ backgroundColor: m.color }}>{m.face}</span><small>{m.name}</small></button>)}</div><button className="text-link check-full" onClick={() => onNavigate('checkin')}>Open full check-in <ArrowRight size={14} /></button></>}
      </div>
    </section>

    <section className="quick-stats">
      <div className="stat-card mood-stat"><div className="stat-head"><span className="stat-icon mint-icon"><Activity size={18} /></span><span className="stat-label">YOUR MOOD, YOUR WAY</span><MoreHorizontal size={17} className="stat-more" /></div><div className="stat-number">{latestMood || 'Not yet'}<span>{latestMood ? ' lately' : ''}</span></div><div className="stat-foot"><span className="tiny-trend"><ArrowDownRight size={13} /> One day at a time</span><span>{entries.length} check-ins</span></div></div>
      <div className="stat-card progress-stat"><div className="stat-head"><span className="stat-icon lavender-icon"><Sprout size={18} /></span><span className="stat-label">SMALL STEPS COUNT</span><MoreHorizontal size={17} className="stat-more" /></div><div className="stat-number">You showed up<span> for you</span></div><div className="stat-foot"><span className="tiny-trend positive"><Sparkles size={13} /> That’s something to be proud of</span></div></div>
      <div className="stat-card support-stat"><div className="stat-head"><span className="stat-icon peach-icon"><HeartHandshake size={18} /></span><span className="stat-label">HERE WHEN YOU NEED</span><MoreHorizontal size={17} className="stat-more" /></div><div className="stat-number">People who <span>get it.</span></div><div className="stat-foot"><button className="tiny-cta" onClick={() => onNavigate('community')}>Find your people <ArrowRight size={13} /></button></div></div>
    </section>
    <section className="how-strip"><div className="how-heading"><span className="section-eyebrow">HOW MINDBRIDGE WORKS</span><b>Support that meets you where you are.</b></div><div className="how-step"><span>01</span><b>Check in</b><small>Notice how you feel, with no pressure.</small></div><div className="how-step"><span>02</span><b>Find your support</b><small>Talk, connect, or explore resources.</small></div><div className="how-step"><span>03</span><b>Take one small step</b><small>Choose what feels right for you.</small></div></section>

    <section className="mid-grid">
      <div className="panel mood-chart-panel">
        <div className="panel-header"><div><span className="section-eyebrow">A LOOK BACK, GENTLY</span><h3>Your mood, over time</h3></div><button className="period-select" onClick={() => onNavigate('checkin')}>This week <ChevronDown size={14} /></button></div>
        <div className="chart-caption"><span>Your check-ins are private, always.</span><span className="chart-legend"><i /> Mood check-in</span></div>
        <div className="mood-chart">{chartData.length > 1 ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 10, right: 4, left: -24, bottom: 0 }}><defs><linearGradient id="moodFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#92cfc0" stopOpacity={0.24} /><stop offset="100%" stopColor="#92cfc0" stopOpacity={0.01} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#edf0f3" strokeDasharray="3 5" /><XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: '#9aa1ae', fontSize: 11 }} dy={9} /><YAxis hide domain={[0, 6]} /><Tooltip formatter={(value: number, _name: string, item: { payload?: { label?: string } }) => [item.payload?.label || value, 'Feeling']} contentStyle={{ borderRadius: 12, border: '1px solid #eef0f4', boxShadow: '0 8px 24px #29335212', fontSize: 12 }} /><Area type="monotone" dataKey="mood" stroke="#77bba9" strokeWidth={2.5} fill="url(#moodFill)" activeDot={{ r: 5, fill: '#77bba9', stroke: '#fff', strokeWidth: 3 }} /></AreaChart></ResponsiveContainer> : <div className="chart-empty">Add a couple more check-ins to see your mood rhythm.</div>}</div>
      </div>
      <div className="panel recommendation-panel"><div className="panel-header"><div><span className="section-eyebrow">A SMALL THING, JUST FOR YOU</span><h3>A gentle nudge</h3></div><span className="sparkle-soft"><Sparkles size={17} /></span></div><div className="rec-illustration"><div className="rec-circle"><Wind size={25} /></div><span className="rec-sparkle spark-a">✧</span><span className="rec-sparkle spark-b">✦</span><span className="rec-leaf">⌁</span></div><h4>{recommendation}</h4><p>{latestMood ? 'A suggestion inspired by your latest check-in — not a prediction. Choose what feels right for you.' : 'A gentle activity to explore whenever you feel like it. Check in to get suggestions informed by your recent mood.'}</p><button className="button outline-button" onClick={() => onNavigate('selfcare')}>Explore this activity <ArrowRight size={14} /></button></div>
    </section>

    <section className="resource-section"><div className="section-heading"><div><span className="section-eyebrow">A FEW WAYS TO RESET</span><h3>Little things that can help</h3></div><button className="text-link" onClick={() => onNavigate('selfcare')}>Explore the self-care zone <ArrowRight size={14} /></button></div><div className="resource-grid">{resourceCards.map((card, i) => <button key={card.title} className="resource-card" onClick={() => onNavigate('selfcare')}><span className={`resource-icon ${card.color}`}><card.icon size={20} /></span><span className="resource-tag">{card.tag}</span><b>{card.title}</b><small>{card.desc}</small><span className="resource-link">{i === 0 ? 'Try a breathing reset' : i === 1 ? 'Find a prompt' : 'Take a mindful break'} <ArrowRight size={13} /></span></button>)}</div></section>
    <section className="privacy-strip"><span><ShieldCheck size={18} /></span><div><b>Your wellbeing data is private by default.</b><small>Mood check-ins and journal notes aren’t visible to peer members or moderators.</small></div><button onClick={() => onNavigate('support')}>How safety works <ArrowRight size={13} /></button></section>
    <section className="community-banner"><div className="banner-art"><div className="banner-orb orb-one" /><div className="banner-orb orb-two" /><div className="banner-heart"><Heart size={20} fill="currentColor" /></div></div><div><span className="section-eyebrow">YOU DON’T HAVE TO DO THIS ALONE</span><h3>Sometimes, being heard is the first step.</h3><p>Share what’s on your mind or find someone who understands. Your identity stays private.</p></div><button className="button banner-button" onClick={() => onNavigate('community')}>Find your people <ArrowRight size={15} /></button></section>
  </div>
}

function Companion({ messages, setMessages, text, setText, loading, sendMessage, remember, setRemember, openCrisis }: {
  messages: Message[]; setMessages: React.Dispatch<React.SetStateAction<Message[]>>; text: string; setText: (value: string) => void; loading: boolean; sendMessage: (text?: string) => void;
  remember: boolean; setRemember: (value: boolean) => void; openCrisis: () => void
}) {
  return <div className="page-enter companion-page">
    <div className="page-heading"><div><span className="section-eyebrow">A NON-JUDGMENTAL SPACE</span><h1>Talk to Mira <span className="mira-sparkle">✳</span></h1><p>Take your time. You can share as much or as little as you like.</p></div><button className="urgent-button" onClick={openCrisis}><Heart size={15} /> I need urgent help</button></div>
    <div className="companion-layout"><div className="chat-card">
      <div className="chat-header"><div className="mira-avatar"><Sparkles size={19} /></div><div><b>Mira <span>· Your Wellness Companion</span></b><small><i className="online-dot" /> Here with you, whenever you need</small></div><button className="icon-btn" title="Start a new conversation" aria-label="Start a new conversation" onClick={() => setMessages([initialMessage])}><MoreHorizontal size={19} /></button></div>
      <div className="chat-safety"><ShieldCheck size={15} /> Mira is an AI companion, not a therapist. You deserve qualified support too.<button onClick={openCrisis}>Get help now</button></div>
      <div className="messages-area">{messages.map((message, index) => <div key={`${index}-${message.role}`} className={`message-row ${message.role}`}><div className={`message-avatar ${message.role}`}>{message.role === 'assistant' ? <Sparkles size={13} /> : 'You'}</div><div className="message-content"><small>{message.role === 'assistant' ? 'Mira' : 'You'}</small><div className={`message-bubble ${message.role}`}>{message.text}</div></div></div>)}{loading && <div className="message-row assistant"><div className="message-avatar assistant"><Sparkles size={13} /></div><div className="message-content"><small>Mira</small><div className="typing-bubble"><i /><i /><i /></div></div></div>}</div>
      {messages.length < 3 && <div className="starter-prompts"><span>NOT SURE WHERE TO START?</span><div>{['I feel overwhelmed with studies', 'I’ve been feeling lonely', 'I need help finding motivation'].map(prompt => <button key={prompt} onClick={() => sendMessage(prompt)}>{prompt} <ArrowUpRight size={13} /></button>)}</div></div>}
      <form className="chat-input-row" onSubmit={event => { event.preventDefault(); sendMessage() }}><textarea aria-label="Message Mira" placeholder="Share whatever feels right..." value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage() } }} rows={1} /><button type="submit" className="send-button" disabled={!text.trim() || loading} aria-label="Send message"><Send size={17} /></button></form>
      <div className="chat-bottom"><label><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} /> Remember this conversation on this device</label><span>Sent to the server for replies. {remember ? 'Saved on this device with your consent.' : 'Not saved by this app.'} <CircleHelp size={13} /></span></div>
    </div><aside className="mira-side"><div className="mira-side-card"><div className="mira-side-art"><div className="mira-side-orbit" /><div className="mira-side-blob"><span>⌁</span></div><span className="mira-side-star star-one">✦</span><span className="mira-side-star star-two">✧</span></div><span className="section-eyebrow">A NOTE FROM MIRA</span><h3>You don’t need the perfect words.</h3><p>There’s no script, no judgment, and no pressure to have it all figured out. Start wherever you are.</p></div><div className="mira-side-card gentle-card"><span className="gentle-icon"><Feather size={17} /></span><h3>One small thing</h3><p>Unclench your jaw. Drop your shoulders. You can pause while you’re here.</p></div><button className="side-link-button" onClick={openCrisis}><LifeBuoy size={16} /> Explore crisis support <ArrowRight size={14} /></button></aside></div>
  </div>
}

function Community({ posts, allPosts, filter, setFilter, search, setSearch, composer, setComposer, text, setText, category, setCategory, createPost, react, report, share, commentDraft, setCommentDraft, addComment, notify, apiOnline, alias }: {
  posts: Post[]; allPosts: Post[]; filter: string; setFilter: (value: string) => void; search: string; setSearch: (value: string) => void; composer: boolean; setComposer: (value: boolean) => void; text: string; setText: (value: string) => void; category: string; setCategory: (value: string) => void; createPost: () => void; react: (id: number) => void; report: (id: number) => void; share: (post: Post) => void; commentDraft: Record<number, string>; setCommentDraft: React.Dispatch<React.SetStateAction<Record<number, string>>>; addComment: (id: number) => void; notify: (message: string) => void; apiOnline: boolean | null; alias?: string
}) {
  const [roomOpen, setRoomOpen] = useState(false)
  const [guidelinesOpen, setGuidelinesOpen] = useState(false)
  const categories = ['All stories', 'Academic Stress', 'Anxiety', 'Relationships', 'Loneliness', 'Motivation', 'General Support']
  return <div className="page-enter community-page"><div className="page-heading community-heading"><div><span className="section-eyebrow">A SPACE TO LISTEN & BE HEARD</span><h1>We’re in this <span>together.</span></h1><p>Real stories, kind words, and the comfort of knowing you’re not the only one.</p></div><button className="button primary" onClick={() => setComposer(!composer)}><Plus size={17} /> Share your story</button></div>
    <div className="community-trust"><div className="trust-icon"><ShieldCheck size={18} /></div><p><b>Your identity stays yours.</b> Posts are shared with an anonymous nickname. Keep contact details private, and help us keep this a kind space.</p><button className="text-link" onClick={() => setGuidelinesOpen(true)}>Community guidelines <ArrowRight size={13} /></button></div>
    <div className="community-layout"><div className="feed-column">
      {composer && <div className="composer-card"><div className="composer-head"><span className="avatar composer-avatar">You</span><div><b>Share a little of what’s on your mind.</b><small>You’ll appear as an anonymous student.</small></div><button className="icon-btn" onClick={() => setComposer(false)} aria-label="Close composer"><X size={18} /></button></div><textarea value={text} onChange={event => setText(event.target.value)} placeholder="This is a judgment-free space. Share what feels comfortable..." maxLength={900} /><div className="composer-actions"><select aria-label="Choose a story category" value={category} onChange={event => setCategory(event.target.value)}>{categories.slice(1).map(item => <option key={item}>{item}</option>)}</select><span>{text.length}/900</span><button className="button primary" onClick={createPost} disabled={!text.trim()}><Send size={15} /> Share anonymously</button></div></div>}
      <div className="feed-toolbar"><div className="filter-tabs">{categories.map(item => <button key={item} className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div><label className="feed-search"><Search size={16} /><input placeholder="Find a story..." value={search} onChange={event => setSearch(event.target.value)} /></label></div>
      <div className="feed-meta"><span><b>{allPosts.length}</b> shared moments</span><button className="sort-button" onClick={() => { setFilter('All stories'); setSearch('') }}>Most recent <ChevronDown size={14} /></button></div>
      <div className="post-list">{posts.map((post, index) => <article key={post.id} className="post-card"><div className="post-top"><div className={`post-avatar avatar-tone-${index % 4}`}>{post.author.slice(-2)}</div><div className="post-author"><b>{post.author}</b><span>{post.time} <i>·</i> <em>{post.category}</em></span></div><button className="icon-btn report-action" aria-label="Report post" title={post.reported ? 'Already reported' : 'Report post to moderators'} disabled={post.reported} onClick={() => report(post.id)}>{post.reported ? <Check size={17} /> : <Flag size={16} />}</button></div><p className="post-text">{post.text}</p><div className="post-actions"><button onClick={() => react(post.id)}><Heart size={16} /> <b>{post.likes}</b> <span>sending warmth</span></button><button onClick={() => document.getElementById(`comment-${post.id}`)?.focus()}><MessageCircle size={16} /> <b>{post.comments.length}</b> <span>kind replies</span></button><button className="share-post" aria-label="Copy post text" title="Copy post text" onClick={() => share(post)}><MoreHorizontal size={17} /></button></div>{post.comments.length > 0 && <div className="comments-list">{post.comments.map((comment, i) => <div className="comment-row" key={`${post.id}-${i}`}><span className="comment-emoji">✳</span><p>{comment}</p></div>)}</div>}<div className="comment-input-row"><span className="comment-avatar"><Smile size={16} /></span><input id={`comment-${post.id}`} value={commentDraft[post.id] || ''} onChange={event => setCommentDraft(current => ({ ...current, [post.id]: event.target.value }))} placeholder="Leave a little kindness..." onKeyDown={event => { if (event.key === 'Enter') addComment(post.id) }} /><button onClick={() => addComment(post.id)} aria-label="Add supportive reply"><ArrowRight size={16} /></button></div></article>)}</div>
      {posts.length === 0 && <div className="empty-feed"><div>✳</div><h3>No stories in this view</h3><p>Try a different filter, or be the first to share.</p><button className="button primary" onClick={() => setComposer(true)}>Share your story</button></div>}
    </div><aside className="community-side"><div className="listening-card"><div className="room-illustration"><div className="room-sun" /><div className="room-person person-a" /><div className="room-person person-b" /><div className="room-person person-c" /><span>✦</span></div><span className="section-eyebrow">ANONYMOUS LISTENING ROOMS</span><h3>Pull up a chair.</h3><p>Find a gentle space to talk with students who get it. No profiles, no pressure — just people listening.</p><div className="room-preview"><span className="room-glyph"><HeartHandshake size={15} /></span><span>{apiOnline ? 'Open topic-based rooms' : 'Anonymous demo room'}</span></div><button className="button room-button" onClick={() => setRoomOpen(true)}>Explore listening rooms <ArrowRight size={14} /></button><small className="room-safety"><ShieldCheck size={13} /> Moderated, anonymous, and kind.</small></div><div className="kindness-card"><span className="kindness-icon"><Heart size={17} /></span><b>A gentle reminder</b><p>You never know what someone else is carrying. Lead with kindness, always.</p></div><div className="community-stat"><span className="community-stat-icon"><HeartHandshake size={18} /></span><div><b>{allPosts.length} stories shared</b><small>Every one a reminder: you’re not alone.</small></div></div></aside></div>
    {roomOpen && <RoomModal close={() => setRoomOpen(false)} notify={notify} apiOnline={apiOnline} alias={alias} />}
    {guidelinesOpen && <GuidelinesModal close={() => setGuidelinesOpen(false)} />}
  </div>
}

function RoomModal({ close, notify, apiOnline, alias }: { close: () => void; notify: (message: string) => void; apiOnline: boolean | null; alias?: string }) {
  const [room, setRoom] = useState('exam-stress')
  const [messages, setMessages] = useState<RoomMessage[]>([])
  const [draft, setDraft] = useState('')
  const topics = [
    { id: 'exam-stress', label: 'Exam stress', icon: BookOpen },
    { id: 'anxiety', label: 'Anxiety & overwhelm', icon: Wind },
    { id: 'loneliness', label: 'Finding connection', icon: HeartHandshake },
    { id: 'general-support', label: 'Open listening room', icon: MessageCircle },
  ]
  useEffect(() => {
    let active = true
    const loadMessages = () => {
      if (!apiOnline) {
        setMessages(readStored(`mb_room_${room}`, []))
        return
      }
      fetch(`${API}/rooms/${room}/messages`).then(async response => {
        if (!response.ok) throw new Error('Room messages could not be loaded.')
        return response.json() as Promise<RoomMessage[]>
      }).then(roomMessages => { if (active) setMessages(roomMessages) })
        .catch(() => { if (active) notify('Could not refresh this listening room. Please try again.') })
    }
    loadMessages()
    const timer = apiOnline ? window.setInterval(loadMessages, 5000) : undefined
    return () => { active = false; if (timer) window.clearInterval(timer) }
  }, [room, apiOnline])
  async function sendRoomMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = draft.trim()
    if (!value) return
    if (hasContactInfo(value)) { notify('For everyone’s privacy, please remove contact details before sharing.'); return }
    if (apiOnline) {
      try {
        const response = await fetch(`${API}/rooms/${room}/messages`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: value, alias: alias || `Student_${Math.floor(1000 + Math.random() * 8999)}` }),
        })
        if (!response.ok) { const result = await response.json(); throw new Error(result.detail || 'Message could not be sent.') }
        const message = await response.json() as RoomMessage
        setMessages(current => [...current, message])
      } catch (error) { notify(error instanceof Error ? error.message : 'Message could not be sent.'); return }
    } else {
      const localMessages = [...messages, { id: Date.now(), author: alias || `Student_${Math.floor(1000 + Math.random() * 8999)}`, text: value }]
      setMessages(localMessages)
      store(`mb_room_${room}`, localMessages)
    }
    setDraft('')
  }
  async function reportRoomMessage(message: RoomMessage) {
    if (apiOnline) {
      try {
        const response = await fetch(`${API}/rooms/${room}/messages/${message.id}/report`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'Listening room report' }) })
        if (!response.ok) throw new Error('The report could not be sent.')
      } catch (error) { notify(error instanceof Error ? error.message : 'The report could not be sent.'); return }
    }
    setMessages(current => current.map(item => item.id === message.id ? { ...item, reported: true } : item))
    if (!apiOnline) store(`mb_room_${room}`, messages.map(item => item.id === message.id ? { ...item, reported: true } : item))
    notify('Thanks for keeping the room supportive. A moderator will review this message.')
  }
  return <div className="modal-backdrop room-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) close() }}>
    <section className="room-modal" role="dialog" aria-modal="true" aria-labelledby="room-title">
      <button className="icon-btn room-close" onClick={close} aria-label="Close listening rooms"><X size={18} /></button>
      <span className="section-eyebrow">ANONYMOUS LISTENING ROOMS</span><h2 id="room-title">A place to listen, together.</h2><p className="room-modal-intro">Choose a topic and share at your own pace. Keep names and contact details private.</p>
      <div className="room-topic-list">{topics.map(topic => <button key={topic.id} className={room === topic.id ? 'active' : ''} onClick={() => setRoom(topic.id)}><topic.icon size={16} /><span>{topic.label}</span>{room === topic.id && <Check size={14} />}</button>)}</div>
      <div className="room-status"><span className="online-dot" /> {apiOnline ? 'Messages refresh automatically every few seconds.' : 'Demo room — messages are saved only in this browser.'}</div>
      <div className="room-message-list">{messages.length ? messages.map(message => <article key={message.id} className="room-message"><div className="room-message-heading"><b>{message.author}</b><button title={message.reported ? 'Already reported' : 'Report message'} aria-label="Report message" disabled={message.reported} onClick={() => reportRoomMessage(message)}>{message.reported ? <Check size={14} /> : <Flag size={14} />}</button></div><p>{message.text}</p></article>) : <div className="room-empty"><HeartHandshake size={20} /><b>A quiet room is still a room.</b><span>Share a gentle thought, or just take a moment to settle in.</span></div>}</div>
      <form className="room-compose" onSubmit={sendRoomMessage}><input aria-label="Write a listening room message" value={draft} onChange={event => setDraft(event.target.value)} maxLength={500} placeholder="Share a thought, or a little kindness..." /><button className="send-button" disabled={!draft.trim()} aria-label="Send room message"><Send size={16} /></button></form>
      <div className="room-modal-footer"><ShieldCheck size={14} /> Kindness is the rule. If someone may be in immediate danger, contact emergency support.<button onClick={close}>Leave room</button></div>
    </section>
  </div>
}

function GuidelinesModal({ close }: { close: () => void }) {
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) close() }}><section className="guidelines-modal" role="dialog" aria-modal="true" aria-labelledby="guidelines-title"><button className="icon-btn guidelines-close" onClick={close} aria-label="Close guidelines"><X size={18} /></button><span className="section-eyebrow">A COMMUNITY BUILT ON CARE</span><h2 id="guidelines-title">A few ways we look out for each other.</h2><ul><li><b>Lead with empathy.</b> Listen without judging, diagnosing, or minimizing someone’s experience.</li><li><b>Protect privacy.</b> Don’t share real names, phone numbers, emails, or social handles here.</li><li><b>Offer support, not instructions.</b> Share what helped you, without telling someone what they must do.</li><li><b>Report harmful content.</b> Moderators review public posts and room messages; private journals and AI conversations stay private.</li><li><b>Use crisis support for urgent danger.</b> MindBridge is not an emergency service. Call 112 in India for immediate danger.</li></ul><button className="button primary wide" onClick={close}>I understand <Check size={14} /></button></section></div>
}

function Checkin({ entries, selected, setSelected, journal, setJournal, save, todayEntry }: {
  entries: MoodEntry[]; selected: Mood | null; setSelected: (mood: Mood) => void; journal: string; setJournal: (note: string) => void; save: () => void; todayEntry?: MoodEntry
}) {
  const [period, setPeriod] = useState<'Week' | 'Month'>('Week')
  const scores: Record<Mood, number> = { Happy: 5, Calm: 4, Neutral: 3, Stressed: 2, Anxious: 2, Sad: 1, Overwhelmed: 1 }
  const chartData = entries.slice(-(period === 'Week' ? 7 : 30)).map(entry => ({
    day: period === 'Week' ? relativeDay(entry.date) : new Date(entry.date + 'T12:00:00').toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
    mood: scores[entry.mood], label: entry.mood,
  }))
  return <div className="page-enter checkin-page"><div className="page-heading"><div><span className="section-eyebrow">NO WRONG ANSWERS HERE</span><h1>Check in with <span>yourself.</span></h1><p>Take a moment. There’s no need to change how you feel — just notice it.</p></div><div className="private-badge"><ShieldCheck size={15} /> Only you can see this</div></div><div className="checkin-layout"><div className="checkin-main panel"><div className="checkin-step"><span>01</span><div><h3>How are you feeling right now?</h3><p>Pick the feeling that comes closest. You can choose more than one over time.</p></div></div><div className="mood-grid">{moods.map(mood => <button key={mood.name} className={`mood-tile ${selected === mood.name ? 'chosen' : ''}`} onClick={() => setSelected(mood.name)}><span className="mood-tile-face" style={{ backgroundColor: mood.color }}>{mood.face}</span><b>{mood.name}</b>{selected === mood.name && <span className="mood-selected"><Check size={12} /></span>}</button>)}</div><div className="journal-block"><div className="journal-title"><div><span className="checkin-step-num">02</span><b>Anything else you’d like to note?</b><small>Totally optional — just for you.</small></div><Feather size={19} /></div><textarea value={journal} onChange={event => setJournal(event.target.value)} placeholder="A thought, a moment, a little win... or leave this blank." maxLength={700} /><span className="journal-count">{journal.length}/700</span></div><div className="checkin-submit"><span><LockIcon /> Private from peers and moderators</span><button className="button primary" onClick={save} disabled={!selected || Boolean(todayEntry)}> {todayEntry ? <><Check size={16} /> Checked in today</> : <>Save my check-in <ArrowRight size={15} /></>}</button></div></div><aside className="checkin-side"><div className="side-affirmation"><span className="affirmation-spark">✳</span><span className="section-eyebrow">A LITTLE NOTE</span><h3>All of your feelings are allowed here.</h3><p>You don’t have to make sense of them right away. Noticing is already enough.</p><div className="affirmation-bottom">A GENTLE REMINDER <span>♡</span></div></div><div className="panel history-panel"><div className="panel-header"><div><span className="section-eyebrow">YOUR PRIVATE SPACE</span><h3>Recent check-ins</h3></div><Activity size={18} className="history-icon" /></div>{entries.length ? entries.slice(-5).reverse().map(entry => <div className="history-row" key={entry.date}><span className="history-mood" style={{ background: moods.find(m => m.name === entry.mood)?.color }}>{moods.find(m => m.name === entry.mood)?.face}</span><span><b>{entry.mood}</b><small>{new Date(entry.date + 'T12:00:00').toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</small></span><span className="history-line" /></div>) : <p className="history-empty">Your check-ins will appear here.</p>}</div></aside></div><div className="panel monthly-panel"><div className="panel-header"><div><span className="section-eyebrow">A PATTERN, NOT A SCORE</span><h3>Your {period.toLowerCase()} at a glance</h3></div><div className="period-tabs" role="group" aria-label="Mood chart period"><button className={period === 'Week' ? 'active' : ''} onClick={() => setPeriod('Week')}>Week</button><button className={period === 'Month' ? 'active' : ''} onClick={() => setPeriod('Month')}>Month</button></div></div><p className="chart-caption">Feelings aren’t grades. This view is simply a way to notice your own rhythm.</p><div className="checkin-chart">{chartData.length > 1 ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 10, right: 10, left: -24, bottom: 0 }}><defs><linearGradient id="checkFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#b5a3d9" stopOpacity={0.28} /><stop offset="100%" stopColor="#b5a3d9" stopOpacity={0.02} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#edf0f3" strokeDasharray="3 5" /><XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: '#9aa1ae', fontSize: 11 }} dy={8} /><YAxis hide domain={[0, 6]} /><Tooltip formatter={(value: number, _name: string, item: { payload?: { label?: string } }) => [item.payload?.label || value, 'Feeling']} contentStyle={{ borderRadius: 12, border: '1px solid #eef0f4' }} /><Area type="monotone" dataKey="mood" stroke="#a795cb" strokeWidth={2.5} fill="url(#checkFill)" activeDot={{ r: 5, fill: '#a795cb', stroke: '#fff', strokeWidth: 3 }} /></AreaChart></ResponsiveContainer> : <div className="chart-empty">Your mood rhythm will take shape as you check in.</div>}</div></div></div>
}
function LockIcon() { return <ShieldCheck size={13} /> }

function SelfCare({ breathing, setBreathing, phase, seconds, stress, setStress, focusMinutes, setFocusMinutes, focusRunning, setFocusRunning, notify, onSupport, apiOnline }: {
  breathing: boolean; setBreathing: (value: boolean) => void; phase: string; seconds: number; stress: string; setStress: (value: string) => void; focusMinutes: number; setFocusMinutes: (value: number) => void; focusRunning: boolean; setFocusRunning: (value: boolean) => void; notify: (message: string) => void; onSupport: () => void; apiOnline: boolean | null
}) {
  const [activeCard, setActiveCard] = useState('')
  const [promptIndex, setPromptIndex] = useState(0)
  const [savedAffirmation, setSavedAffirmation] = useState(false)
  const [publishedResources, setPublishedResources] = useState<ManagedResource[]>([])
  const prompts = ['What is one thing I handled better than I expected?', 'What would I say to a friend feeling this way?', 'What can wait until tomorrow?', 'What is something small that brought me comfort?']
  useEffect(() => {
    if (!apiOnline) return
    fetch(`${API}/resources`).then(async response => {
      if (!response.ok) throw new Error('Could not load wellness resources.')
      return response.json() as Promise<ManagedResource[]>
    }).then(setPublishedResources).catch(() => notify('The wellness library could not refresh right now.'))
  }, [apiOnline])
  return <div className="page-enter selfcare-page"><div className="page-heading"><div><span className="section-eyebrow">A TOOLKIT, NOT A TO-DO LIST</span><h1>Make a little room <span>for you.</span></h1><p>Choose what feels helpful. Leave the rest for another day.</p></div><div className="selfcare-head-icon"><Flower2 size={27} /></div></div>
    <section className="stress-action panel"><div className="stress-icon"><Zap size={20} /></div><div className="stress-content"><span className="section-eyebrow">STRESS → ACTION</span><h3>What feels like the biggest thing right now?</h3><p>Let’s find one small, doable next step. No pressure to fix everything.</p><div className="stress-options">{['Exam or deadline', 'Too much on my plate', 'Hard to get started', 'Something else'].map(option => <button className={stress === option || (stress === 'exam' && option.startsWith('Exam')) ? 'selected' : ''} key={option} onClick={() => setStress(stress === option ? '' : option)}>{option}</button>)}</div>{stress && <div className="action-suggestion"><span><Sparkles size={17} /></span><div><b>Your next tiny step</b><p>{stress.toLowerCase().includes('exam') || stress === 'exam' ? 'Choose just one topic. Set a 15-minute timer, and only focus on getting started — not finishing.' : stress.toLowerCase().includes('plate') ? 'Write everything down. Circle the one thing that truly needs your attention today, and let the rest wait.' : stress.toLowerCase().includes('started') ? 'Make the task so small it feels easy: open the document, write one sentence, or ask one question.' : 'Take one slow breath. Name what you need in this moment, then consider one person you could ask for support.'}</p></div><button className="text-link" onClick={() => notify('Small steps count. You can always come back to this idea.')}>I’ll try this <Check size={14} /></button></div>}</div><div className="stress-decoration">✳</div></section>
    <section className="wellness-section"><div className="section-heading"><div><span className="section-eyebrow">PICK WHAT FEELS RIGHT</span><h3>A few gentle ways to reset</h3></div><span className="wellness-aside"><Heart size={14} /> No streaks. No pressure.</span></div>
      <div className="wellness-grid">{resourceCards.map((card, i) => <article className={`wellness-card wellness-${card.color}`} key={card.title}><div className={`wellness-icon ${card.color}`}><card.icon size={21} /></div><span className="resource-tag">{card.tag}</span><h3>{card.title}</h3><p>{card.desc}</p><button className="wellness-link" onClick={() => setActiveCard(activeCard === card.title ? '' : card.title)}>{activeCard === card.title ? 'Close activity' : i === 0 ? 'Start breathing' : i === 1 ? 'Open a prompt' : 'Start a break'} <ArrowRight size={14} /></button>
        {activeCard === card.title && (i === 0 ? <div className="inline-activity"><div className={`breath-circle ${breathing ? 'breathing' : ''}`}><span>{breathing ? phase : 'Breathe'}</span></div><p>{breathing ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} · follow the circle` : 'In for 4 · hold for 4 · out for 4 · rest for 4'}</p><button className="button primary small-button" onClick={() => setBreathing(!breathing)}>{breathing ? 'Finish when ready' : 'Begin breathing'}</button></div> : i === 1 ? <div className="prompt-box"><span>YOUR JOURNAL PROMPT</span><p>{prompts[promptIndex]}</p><button onClick={() => setPromptIndex((promptIndex + 1) % prompts.length)}>Give me another <ArrowRight size={13} /></button></div> : <div className="break-box"><span>ONE MINDFUL BREAK</span><p>Look away from your screen. Stretch your hands. Take a sip of water. You can return when you’re ready.</p><button onClick={() => notify('Your break is yours. No timer, no rush.')}>I’m taking a break <Check size={13} /></button></div>)}
      </article>)}</div>
    </section>
    {publishedResources.length > 0 && <section className="panel published-library"><div className="panel-header"><div><span className="section-eyebrow">SHARED BY YOUR COMMUNITY TEAM</span><h3>More in the wellness library</h3></div><BookOpen size={18} /></div><div className="published-resource-list">{publishedResources.map(resource => <article key={resource.id}><span className="resource-icon lilac"><BookOpen size={18} /></span><div><span className="resource-tag">{resource.category}</span><b>{resource.title}</b><p>{resource.description}</p></div></article>)}</div></section>}
    <section className="wellness-bottom-grid"><div className="focus-card"><span className="focus-icon"><Timer size={20} /></span><span className="section-eyebrow">EXAM STRESS MODE</span><h3>One thing at a time.</h3><p>A gentle focus session, with permission to pause.</p><div className="focus-timer"><span>{String(focusMinutes).padStart(2, '0')}<small>MIN</small></span><div className="focus-controls"><button onClick={() => setFocusMinutes(Math.min(60, focusMinutes + 5))} aria-label="Add five minutes"><Plus size={14} /></button><button onClick={() => setFocusMinutes(Math.max(5, focusMinutes - 5))} aria-label="Remove five minutes">−</button></div></div><button className="button focus-button" onClick={() => setFocusRunning(!focusRunning)}>{focusRunning ? <><Pause size={15} /> Pause session</> : <><Play size={15} /> Start a focus session</>}</button><small className="focus-note">{focusRunning ? 'Your focus session is in progress.' : 'You can stop or take a break whenever you want.'}</small></div><div className="affirmations-card"><span className="affirmation-plant">❋</span><span className="section-eyebrow">A THOUGHT TO KEEP</span><h3>You are allowed to take things at your own pace.</h3><div className="affirmation-bottom">A GENTLE REMINDER <span>♡</span></div><button onClick={() => { setSavedAffirmation(!savedAffirmation); notify(savedAffirmation ? 'Affirmation removed from saved items.' : 'Affirmation saved on this device.') }} aria-label={savedAffirmation ? 'Remove saved affirmation' : 'Save affirmation'}><Heart size={16} fill={savedAffirmation ? 'currentColor' : 'none'} /> {savedAffirmation ? 'Saved for later' : 'Keep this close'}</button></div></section>
    <section className="selfcare-disclaimer"><ShieldCheck size={16} /><p>These activities are for general wellbeing and aren’t a substitute for professional mental health care. If you need more support, <button onClick={onSupport}>we’re here to help you find it.</button></p></section>
  </div>
}

function Support({ openCrisis }: { openCrisis: () => void }) {
  return <div className="page-enter support-page"><div className="page-heading"><div><span className="section-eyebrow">SUPPORT WITHOUT STIGMA</span><h1>Help is a brave <span>first step.</span></h1><p>You don’t have to be in crisis to deserve support. Let’s find what feels right for you.</p></div><div className="support-heading-icon"><LifeBuoy size={27} /></div></div>
    <section className="support-emergency"><div className="emergency-symbol"><Heart size={23} /></div><div className="emergency-copy"><span>IF YOU OR SOMEONE ELSE IS IN IMMEDIATE DANGER</span><h2>Call 112 in India</h2><p>India’s national emergency number. Use this for immediate emergencies and urgent danger.</p></div><a className="emergency-call" href="tel:112"><span>Call now</span><ArrowUpRight size={17} /></a></section>
    <div className="support-columns"><section className="support-main"><div className="section-heading"><div><span className="section-eyebrow">TALK TO SOMEONE</span><h3>Verified support in India</h3></div><span className="verified-label"><ShieldCheck size={14} /> Official sources</span></div><article className="helpline-card"><div className="helpline-icon tele"><HeartHandshake size={20} /></div><div className="helpline-info"><span className="resource-tag">GOVERNMENT OF INDIA · TELE-MANAS</span><h3>Tele-MANAS</h3><p>National Tele Mental Health Programme for mental health support.</p><div className="helpline-meta"><span><Clock3 size={14} /> Service availability may vary</span><span><ShieldCheck size={14} /> Government service</span></div></div><div className="helpline-number"><b>14416</b><small>or 1-800-891-4416</small><a href="tel:14416">Call Tele-MANAS <ArrowRight size={13} /></a></div></article><p className="source-note">Numbers and service information are shown from Government of India Tele-MANAS resources. Call charges, language availability, and operating hours may vary. <a href="https://mohfw.gov.in/" target="_blank" rel="noreferrer">Check the Ministry of Health and Family Welfare site ↗</a></p>
    <div className="professional-card"><div className="professional-icon"><BookOpen size={19} /></div><div><span className="section-eyebrow">CAMPUS SUPPORT</span><h3>Start with someone you trust.</h3><p>Your campus may have a counsellor, student wellbeing office, or trusted faculty member. Check your college’s official website or student handbook for current contact details.</p><ul><li>Ask a trusted faculty member or student support office.</li><li>You can ask about privacy and confidentiality before sharing.</li><li>You’re allowed to bring a friend to help you feel comfortable.</li></ul></div></div>
    <div className="professional-card seeking-card"><div className="professional-icon lavender-icon"><Compass size={19} /></div><div><span className="section-eyebrow">WHAT TO EXPECT</span><h3>Reaching out can be simple.</h3><p>You don’t need to know exactly what to say. Try: “I haven’t been feeling like myself, and I’d like to talk to someone.” A qualified professional can help you explore what support might work for you.</p></div></div></section>
    <aside className="support-side"><div className="support-side-card"><div className="support-side-art"><div className="support-side-heart"><Heart size={25} fill="currentColor" /></div><span className="support-star one">✦</span><span className="support-star two">✧</span></div><span className="section-eyebrow">RIGHT HERE, RIGHT NOW</span><h3>Let’s get through this moment together.</h3><p>If you’re feeling overwhelmed or unsure what to do next, start here.</p><button className="button primary wide" onClick={openCrisis}>Open immediate support <ArrowRight size={15} /></button><small>If immediate danger, call <b>112</b>.</small></div><div className="support-note"><ShieldCheck size={17} /><div><b>Your privacy matters.</b><p>MindBridge is not an emergency service. Your private check-ins aren’t visible to moderators.</p></div></div></aside></div>
    <div className="crisis-guidance"><span className="guidance-icon"><Heart size={18} /></span><div><b>Supporting someone else?</b><p>Stay with them if it’s safe, listen without judgment, and help them connect to a trusted person or emergency support. If there is immediate danger, call 112.</p></div></div>
  </div>
}

function CrisisModal({ close }: { close: () => void }) {
  return <div className="modal-backdrop crisis-backdrop"><section className="crisis-modal" role="dialog" aria-modal="true" aria-labelledby="crisis-title"><button className="icon-btn crisis-close" onClick={close} aria-label="Close support dialog"><X size={18} /></button><div className="crisis-modal-icon"><Heart size={23} /></div><span className="section-eyebrow">YOU DESERVE SUPPORT RIGHT NOW</span><h2 id="crisis-title">Let’s connect you with a person.</h2><p className="crisis-intro">I’m glad you reached out. I’m an AI, so I can’t keep you safe — but a real person can support you through this moment.</p><a className="crisis-call-card" href="tel:112"><span className="crisis-call-icon"><LifeBuoy size={19} /></span><span><b>In immediate danger? Call 112</b><small>India’s national emergency number</small></span><ArrowUpRight size={17} /></a><a className="crisis-call-card tele-card" href="tel:14416"><span className="crisis-call-icon"><HeartHandshake size={19} /></span><span><b>Tele-MANAS: 14416</b><small>India’s national mental health support service</small></span><ArrowUpRight size={17} /></a><div className="crisis-next"><b>If calling feels hard right now:</b><p>Move closer to another person, tell someone you trust “I need you to stay with me,” or go to your nearest hospital emergency department. If possible, don’t stay alone.</p></div><div className="crisis-modal-footer"><ShieldCheck size={14} /> You are not a burden. You deserve help beyond this chat.<button onClick={close}>I understand</button></div></section></div>
}

type ManagedResource = { id: number; title: string; category: string; description: string; published: number }
type RoomReport = { id: number; room: string; author: string; text: string }

function Admin({ posts, setPosts, tab, setTab, notify, user, apiOnline }: { posts: Post[]; setPosts: React.Dispatch<React.SetStateAction<Post[]>>; tab: string; setTab: (value: string) => void; notify: (message: string) => void; user: AppUser | null; apiOnline: boolean | null }) {
  const [loadError, setLoadError] = useState('')
  const [roomReports, setRoomReports] = useState<RoomReport[]>([])
  const [resources, setResources] = useState<ManagedResource[]>([])
  const [resourceTitle, setResourceTitle] = useState('')
  const [resourceCategory, setResourceCategory] = useState('Self-care')
  const [resourceDescription, setResourceDescription] = useState('')
  const reported = posts.filter(post => post.reported)
  const tabs = ['Reports', 'Room reports', 'All posts', 'Resources', 'Overview']

  useEffect(() => {
    if (!user?.token || user.role !== 'moderator') {
      setLoadError('Moderator access is required. Ask your platform administrator to grant access.')
      return
    }
    if (!apiOnline) {
      setLoadError('The moderation API is offline. Reconnect to load or change server data.')
      return
    }
    setLoadError('')
    const endpoint = tab === 'Reports' ? '/moderation/reports'
      : tab === 'Room reports' ? '/moderation/room-reports'
        : tab === 'All posts' ? '/moderation/posts'
          : tab === 'Resources' ? '/moderation/resources' : ''
    if (!endpoint) return
    fetch(`${API}${endpoint}`, { headers: { Authorization: `Bearer ${user.token}` } })
      .then(async response => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.detail || 'Could not load moderation data.')
        return result
      })
      .then(result => {
        if (tab === 'Reports' || tab === 'All posts') setPosts(result as Post[])
        else if (tab === 'Room reports') setRoomReports(result as RoomReport[])
        else setResources(result as ManagedResource[])
      })
      .catch(error => setLoadError(error instanceof Error ? error.message : 'Could not load moderation data.'))
  }, [tab, user?.token, user?.role, apiOnline, setPosts])

  async function moderate(path: string, method: 'POST' | 'DELETE', onSuccess: () => void, message: string) {
    if (!user?.token || user.role !== 'moderator') { setLoadError('Moderator access is required.'); return }
    if (apiOnline) {
      try {
        const response = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${user.token}` } })
        if (!response.ok) {
          const result = await response.json()
          throw new Error(result.detail || 'Moderation action could not be completed.')
        }
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : 'Moderation action could not be completed.')
        return
      }
    }
    onSuccess()
    setLoadError('')
    notify(message)
  }

  async function saveResource(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user?.token || user.role !== 'moderator' || !apiOnline) { setLoadError('Connect as a moderator to save resources.'); return }
    try {
      const response = await fetch(`${API}/moderation/resources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
        body: JSON.stringify({ title: resourceTitle, category: resourceCategory, description: resourceDescription, published: true }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Resource could not be saved.')
      setResources(current => [result as ManagedResource, ...current])
      setResourceTitle(''); setResourceDescription('')
      notify('Wellness resource added to the library.')
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Resource could not be saved.')
    }
  }

  async function toggleResource(resource: ManagedResource) {
    if (!user?.token || user.role !== 'moderator' || !apiOnline) { setLoadError('Connect as a moderator to update resources.'); return }
    const next = { ...resource, published: resource.published ? 0 : 1 }
    try {
      const response = await fetch(`${API}/moderation/resources/${resource.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
        body: JSON.stringify({ ...next, published: Boolean(next.published) }),
      })
      if (!response.ok) { const result = await response.json(); throw new Error(result.detail || 'Resource could not be updated.') }
      setResources(current => current.map(item => item.id === resource.id ? next : item))
      notify(next.published ? 'Resource published.' : 'Resource hidden from students.')
    } catch (error) { setLoadError(error instanceof Error ? error.message : 'Resource could not be updated.') }
  }

  if (!user?.token || user.role !== 'moderator') {
    return <div className="page-enter admin-page"><div className="page-heading"><div><span className="section-eyebrow">MODERATOR WORKSPACE</span><h1>Community <span>care.</span></h1><p>This area is only available to authorized moderators.</p></div><span className="moderator-badge"><ShieldCheck size={15} /> Restricted</span></div><div className="admin-notice"><Shield size={17} /><p><b>Privacy by design.</b> Moderators can review public content only; private conversations and journal entries are never available here.</p></div><div className="admin-empty"><ShieldCheck size={23} /><b>Moderator access is required.</b><span>Ask your platform administrator to grant your account access.</span></div></div>
  }

  return <div className="page-enter admin-page"><div className="page-heading"><div><span className="section-eyebrow">MODERATOR WORKSPACE</span><h1>Community <span>care.</span></h1><p>Keep this space safe, welcoming, and supportive for everyone.</p></div><span className="moderator-badge"><ShieldCheck size={15} /> Moderator view</span></div><div className="admin-notice"><Shield size={17} /><p><b>Privacy by design.</b> Moderators can review public posts and room messages only. Private conversations and journal entries are never accessible here.</p></div>
    <div className="admin-tabs">{tabs.map(item => <button className={tab === item ? 'active' : ''} key={item} onClick={() => setTab(item)}>{item}{item === 'Reports' && reported.length > 0 && <span>{reported.length}</span>}</button>)}</div>
    {loadError && <div className="admin-error" role="alert">{loadError}</div>}
    {tab === 'Reports' || tab === 'All posts' ? <div className="panel admin-table"><div className="admin-table-head"><span>ANONYMOUS POST</span><span>CATEGORY</span><span>STATUS</span><span>ACTION</span></div>{(tab === 'Reports' ? reported : posts).map(post => <div className="admin-post-row" key={post.id}><div className="admin-post-copy"><b>{post.author}</b><p>{post.text}</p></div><span className="admin-category">{post.category}</span><span className={`admin-status ${post.reported ? 'reported' : ''}`}>{post.reported ? 'Needs review' : 'Visible'}</span><div className="admin-actions">{post.reported && <button onClick={() => moderate(`/moderation/posts/${post.id}/dismiss`, 'POST', () => setPosts(current => current.map(item => item.id === post.id ? { ...item, reported: false } : item)), 'Report reviewed; post remains visible.')}>Dismiss</button>}<button className="remove-button" onClick={() => moderate(`/moderation/posts/${post.id}`, 'DELETE', () => setPosts(current => current.filter(item => item.id !== post.id)), 'Post removed from the community.')}>Remove</button></div></div>)}{(tab === 'Reports' ? reported : posts).length === 0 && <div className="admin-empty"><ShieldCheck size={23} /><b>{tab === 'Reports' ? 'You’re all caught up.' : 'No community posts yet.'}</b><span>{tab === 'Reports' ? 'New reports will appear here for review.' : 'Posts will appear here as students share.'}</span></div>}</div>
      : tab === 'Room reports' ? <div className="panel admin-table"><div className="admin-table-head"><span>ANONYMOUS MESSAGE</span><span>ROOM</span><span>STATUS</span><span>ACTION</span></div>{roomReports.map(message => <div className="admin-post-row" key={message.id}><div className="admin-post-copy"><b>{message.author}</b><p>{message.text}</p></div><span className="admin-category">{message.room}</span><span className="admin-status reported">Needs review</span><div className="admin-actions"><button onClick={() => moderate(`/moderation/room-messages/${message.id}/dismiss`, 'POST', () => setRoomReports(current => current.filter(item => item.id !== message.id)), 'Room report dismissed.')}>Dismiss</button><button className="remove-button" onClick={() => moderate(`/moderation/room-messages/${message.id}`, 'DELETE', () => setRoomReports(current => current.filter(item => item.id !== message.id)), 'Room message removed.')}>Remove</button></div></div>)}{roomReports.length === 0 && <div className="admin-empty"><ShieldCheck size={23} /><b>No room reports to review.</b><span>Reported listening room messages will appear here.</span></div>}</div>
      : tab === 'Resources' ? <div className="panel admin-resources"><div className="panel-header"><div><span className="section-eyebrow">WELLNESS LIBRARY</span><h3>Manage resources</h3></div></div><form className="resource-editor" onSubmit={saveResource}><input aria-label="Resource title" value={resourceTitle} onChange={event => setResourceTitle(event.target.value)} placeholder="Resource title" minLength={2} maxLength={80} required /><input aria-label="Resource category" value={resourceCategory} onChange={event => setResourceCategory(event.target.value)} placeholder="Category" minLength={2} maxLength={40} required /><textarea aria-label="Resource description" value={resourceDescription} onChange={event => setResourceDescription(event.target.value)} placeholder="Briefly describe this resource..." minLength={4} maxLength={300} required /><button className="button primary" type="submit"><Plus size={14} /> Add resource</button></form>{resources.map(item => <div className="admin-resource-row" key={item.id}><span className="resource-icon lilac"><BookOpen size={18} /></span><span><b>{item.title}</b><small>{item.category} · {item.description}</small></span><button className={`resource-toggle ${item.published ? 'published' : ''}`} onClick={() => toggleResource(item)}>{item.published ? 'Published' : 'Hidden'}</button></div>)}{resources.length === 0 && <div className="admin-empty"><BookOpen size={23} /><b>No resources yet.</b><span>Add one above to begin building the wellness library.</span></div>}</div>
      : <div className="admin-overview"><div className="admin-metric"><span className="stat-icon mint-icon"><MessageCircle size={18} /></span><small>COMMUNITY POSTS</small><b>{posts.length}</b><span>Public, anonymous posts</span></div><div className="admin-metric"><span className="stat-icon peach-icon"><Flag size={18} /></span><small>OPEN POST REPORTS</small><b>{reported.length}</b><span>Awaiting moderator review</span></div><div className="admin-metric"><span className="stat-icon lavender-icon"><ShieldCheck size={18} /></span><small>PRIVACY STATUS</small><b>Protected</b><span>Private data stays private</span></div></div>}
    <div className="admin-footer"><ShieldCheck size={14} /> Aggregate engagement stats only. No private student data is collected or displayed.</div>
  </div>
}
