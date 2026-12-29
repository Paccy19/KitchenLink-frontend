import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ChevronRight,
  CornerDownRight,
  Ban,
  Check,
  CheckCheck,
  ExternalLink,
  FileText,
  Flag,
  ImagePlus,
  Info,
  LogOut,
  Loader2,
  Megaphone,
  MessageCircle,
  MoreVertical,
  Pencil,
  Paperclip,
  Scissors,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { neighbourApi, neighbourToken } from '../api/neighbourApi';
import { getToken } from '../api/authSession';
import SwitchAccountButton from '../components/common/SwitchAccountButton';
import { useLanguage } from '../i18n/LanguageContext';

/**
 * My Neighbour: messages between people on KitchenLink, whatever their role.
 * The inbox lists direct chats and, as links, the person's other
 * conversations (kitchen chats, big events, taxi rides, support). No sockets:
 * an open chat refreshes every 4 seconds and the inbox every 10.
 */
const MAX_LENGTH = 1000;
const MAX_FILE_MB = 10;
const MAX_VIDEO_MB = 25;
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', ...VIDEO_TYPES].join(',');
const POST_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', ...VIDEO_TYPES].join(',');
const CATEGORY_LABEL = { direct: 'Person', group: 'Group', order: 'Kitchen', event: 'Big event', taxi: 'Taxi', support: 'Support' };
const REASONS = [
  { key: 'spam', label: 'Spam' },
  { key: 'harassment', label: 'Harassment or bullying' },
  { key: 'scam', label: 'Scam or fraud' },
  { key: 'inappropriate', label: 'Something inappropriate' },
  { key: 'other', label: 'Something else' },
];

const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || '?';

const timeLabel = (iso) => {
  if (!iso) return '';
  const date = new Date(iso);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return date.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

/** A photo, video or PDF that needs the sign-in token: checks the size and type before upload. */
const checkMedia = (file, t, { allowPdf = true } = {}) => {
  const isVideo = VIDEO_TYPES.includes(file.type);
  const allowed = (allowPdf ? FILE_TYPES : POST_MEDIA_TYPES).split(',');
  if (!allowed.includes(file.type)) return allowPdf ? t('Send a photo (JPG, PNG, WebP), a short video (MP4, WebM, MOV) or a PDF.') : t('Add a photo (JPG, PNG, WebP) or a short video (MP4, WebM, MOV).');
  if (isVideo && file.size > MAX_VIDEO_MB * 1024 * 1024) return t('Videos can be at most 25 MB.');
  if (!isVideo && file.size > MAX_FILE_MB * 1024 * 1024) return t('Files can be at most 10 MB.');
  return '';
};

function Avatar({ name, online, size = 'w-10 h-10', group = false }) {
  return (
    <span className={`relative ${size} flex-shrink-0 rounded-full ${group ? 'bg-[#8a5332]' : 'bg-[#542813]'} text-white text-xs font-black flex items-center justify-center`}>
      {group ? <Users className="w-4 h-4" /> : initials(name)}
      {online && <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white" aria-label="Online" />}
    </span>
  );
}

export default function NeighbourPage() {
  const [params, setParams] = useSearchParams();
  const selected = params.get('c') || '';
  const signedIn = Boolean(neighbourToken());
  const customerSignedIn = Boolean(getToken('customer'));
  const [panel, setPanel] = useState(null); // 'find' | 'settings' | 'newgroup' | 'groupinfo' | null
  // The list on the left: your chats, or everyone on KitchenLink to pick from.
  // A notification about a comment opens Posts (`?tab=posts&post=<id>`).
  const [tab, setTab] = useState(() => (params.get('tab') === 'posts' ? 'posts' : 'chats'));
  const autoSwitched = useRef(params.get('tab') === 'posts');
  // No chats yet: show everyone straight away, so there is someone to pick.
  const onInboxEmpty = useCallback(() => {
    if (autoSwitched.current) return;
    autoSwitched.current = true;
    setTab('people');
  }, []);

  const select = (id) => {
    const next = new URLSearchParams(params);
    if (id) next.set('c', id);
    else next.delete('c');
    setParams(next, { replace: false });
    setPanel(null);
  };

  if (!signedIn) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <Users className="w-10 h-10 mx-auto text-[#8a5332]" />
        <h1 className="mt-4 text-2xl font-black text-gray-900">My Neighbour</h1>
        <p className="mt-2 text-sm text-stone-600">Sign in to message people on KitchenLink.</p>
        <Link to="/login" className="inline-flex mt-6 px-5 py-2.5 rounded-xl bg-[#542813] text-white text-sm font-bold">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-0 sm:px-4 py-0 sm:py-6">
      <div className="bg-white sm:rounded-3xl sm:border border-stone-200 overflow-hidden flex h-[calc(100dvh-128px-env(safe-area-inset-bottom))] sm:h-[calc(100dvh-210px)] lg:h-[calc(100dvh-140px)] min-h-[420px]">
        <aside className={`${selected || panel ? 'hidden md:flex' : 'flex'} w-full md:w-[360px] flex-col border-r border-stone-100 min-w-0`}>
          <div className="flex gap-1 p-2 border-b border-stone-100" role="tablist" aria-label="My Neighbour">
            {[['chats', 'Chats', MessageCircle], ['people', 'Everyone', Users], ['groups', 'Groups', Users], ['posts', 'Posts', Megaphone]].map(([key, label, Icon]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => { autoSwitched.current = true; setTab(key); }} className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-1 py-2 rounded-xl text-xs font-bold ${tab === key ? 'bg-[#542813] text-white' : 'text-stone-600 hover:bg-stone-100'}`}>
                <Icon className="w-4 h-4 flex-shrink-0" /> <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
          {/* Switch account stays in sight here too, on every tab. */}
          {customerSignedIn && <SwitchAccountButton className="mx-2 mt-2" />}
          <Link to="/neighbour/services" className="mx-2 mt-2 flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-100 text-[#542813] text-xs font-bold hover:bg-amber-100">
            <Scissors className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1 min-w-0 truncate">Nearby services: book and pay</span>
            <ChevronRight className="w-4 h-4 flex-shrink-0" />
          </Link>
          {tab === 'people' ? (
            <FindPeople embedded onOpened={select} />
          ) : tab === 'groups' ? (
            <GroupsList selected={selected} onSelect={select} onNew={() => setPanel('newgroup')} />
          ) : tab === 'posts' ? (
            <PostsFeed onOpened={select} focusPost={params.get('post') || ''} />
          ) : (
            <Inbox selected={selected} onSelect={select} onFind={() => setTab('people')} onSettings={() => setPanel('settings')} onEmpty={onInboxEmpty} />
          )}
        </aside>
        <section className={`${selected || panel ? 'flex' : 'hidden md:flex'} flex-1 flex-col min-w-0`}>
          {panel === 'find' ? (
            <FindPeople onClose={() => setPanel(null)} onOpened={select} />
          ) : panel === 'settings' ? (
            <NeighbourSettings onClose={() => setPanel(null)} />
          ) : panel === 'newgroup' ? (
            <NewGroup onClose={() => setPanel(null)} onCreated={(id) => { setTab('groups'); select(id); }} />
          ) : panel === 'groupinfo' && selected ? (
            <GroupInfo id={selected} onClose={() => setPanel(null)} onLeft={() => { setPanel(null); select(''); }} />
          ) : selected ? (
            <Conversation key={selected} id={selected} onBack={() => select('')} onGroupInfo={() => setPanel('groupinfo')} />
          ) : tab === 'posts' ? (
            // Wide screens: people offering a service beside the posts.
            <FindPeople embedded providers onOpened={select} />
          ) : (
            // Wide screens: the posts, so everyone sees them straight away.
            <PostsFeed onOpened={select} />
          )}
        </section>
      </div>
    </div>
  );
}

function Inbox({ selected, onSelect, onFind, onSettings, onEmpty }) {
  const [filter, setFilter] = useState('all');
  // Only the four filters (All, Unread, Archived, Other services): no second row.
  const category = '';
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  // "Other services" lists people offering a service instead of conversations.
  const services = filter === 'services';
  const query = useQuery({
    queryKey: ['neighbour', 'inbox', filter, category, q],
    queryFn: () => neighbourApi.inbox({ filter, category: category || undefined, q: q.trim() || undefined }),
    refetchInterval: 10000,
    enabled: !services,
  });
  const items = query.data?.conversations || [];
  const noChatsAtAll = !services && query.isSuccess && items.length === 0 && filter === 'all' && !category && !q.trim();
  useEffect(() => {
    if (noChatsAtAll) onEmpty?.();
  }, [noChatsAtAll, onEmpty]);

  return (
    <>
      <div className="p-4 border-b border-stone-100 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-black text-gray-900">My Neighbour</h1>
            <p className="text-xs text-stone-500">Messages with people on KitchenLink</p>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={onFind} aria-label="Find people" title="Find people" className="p-2 rounded-xl hover:bg-stone-100 text-stone-700">
              <UserPlus className="w-5 h-5" />
            </button>
            <button type="button" onClick={onSettings} aria-label="My Neighbour settings" title="Settings" className="p-2 rounded-xl hover:bg-stone-100 text-stone-700">
              <Settings className="w-5 h-5" />
            </button>
          </div>
        </div>
        {!services && (
          <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-stone-200 focus-within:border-[#542813]">
            <Search className="w-4 h-4 text-stone-400" />
            <input value={q} onChange={(event) => setQ(event.target.value.slice(0, 60))} placeholder="Search conversations" aria-label="Search conversations" className="flex-1 bg-transparent outline-none text-sm min-w-0" />
          </label>
        )}
        <div className="flex flex-wrap gap-1.5">
          {[['all', 'All'], ['unread', 'Unread'], ['archived', 'Archived'], ['services', 'Other services']].map(([key, label]) => (
            <button key={key} type="button" onClick={() => setFilter(key)} className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap ${filter === key ? 'bg-[#542813] text-white' : 'bg-stone-100 text-stone-600'}`}>
              {key === 'services' && <Wrench className="w-3 h-3" />}{label}
            </button>
          ))}
        </div>
      </div>
      {services ? (
        <FindPeople embedded providers onOpened={onSelect} />
      ) : (
      <div className="flex-1 overflow-y-auto">
        {query.isLoading ? (
          <p className="p-6 text-sm text-stone-400">Loading…</p>
        ) : query.error ? (
          <p className="p-6 text-sm text-red-600">{query.error.message}</p>
        ) : items.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-bold text-gray-900">No conversations yet</p>
            <p className="text-xs text-stone-500 mt-1">Pick anyone on KitchenLink and say hello.</p>
            <button type="button" onClick={onFind} className="mt-3 text-sm font-bold text-[#542813] hover:underline">See everyone</button>
          </div>
        ) : (
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => (item.read_only ? navigate(item.open_url) : onSelect(item.id))}
                  className={`w-full text-left px-4 py-3 flex items-center gap-3 border-b border-stone-50 hover:bg-stone-50 ${selected === item.id ? 'bg-[#fbf6ee]' : ''}`}
                >
                  <Avatar name={item.title} online={item.with?.online} group={item.category === 'group'} />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2">
                      <span className={`truncate text-sm ${item.unread_count ? 'font-black text-gray-900' : 'font-bold text-gray-800'}`} data-no-translate>{item.title}</span>
                      <span className="ml-auto text-[10px] text-stone-400 flex-shrink-0">{timeLabel(item.last_message_at)}</span>
                    </span>
                    <span className="flex items-center gap-2 mt-0.5">
                      {item.category !== 'direct' && (
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#8a5332] flex-shrink-0">{CATEGORY_LABEL[item.category]}</span>
                      )}
                      <span className={`truncate text-xs ${item.unread_count ? 'text-gray-900 font-semibold' : 'text-stone-500'}`} data-no-translate>
                        {item.last_message_mine ? 'You: ' : ''}{item.last_message_preview}
                      </span>
                      {item.unread_count > 0 && (
                        <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-[#542813] text-white text-[10px] font-black flex items-center justify-center flex-shrink-0">{item.unread_count}</span>
                      )}
                      {item.read_only && <ExternalLink className="w-3.5 h-3.5 text-stone-300 flex-shrink-0 ml-auto" />}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      )}
    </>
  );
}

/** Services someone offers, as small tags. */
function ServiceTags({ services }) {
  if (!services?.length) return null;
  return (
    <span className="flex flex-wrap gap-1 mt-1">
      {services.map((service) => (
        <span key={service} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#fbf3e8] text-[#8a5332] text-[10px] font-bold" data-no-translate>
          <Wrench className="w-2.5 h-2.5" /> {service}
        </span>
      ))}
    </span>
  );
}

function FindPeople({ onClose, onOpened, embedded = false, providers = false }) {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);
  const query = useQuery({
    queryKey: ['neighbour', 'people', providers ? 'providers' : 'all', term, page],
    // No name typed: everyone who can be found, most recently active first.
    // `providers`: only people offering a service ("Other services").
    queryFn: () => neighbourApi.searchPeople({ q: term || undefined, page, provides: providers ? 1 : undefined }),
    enabled: term.replace(/^@/, '').length !== 1,
    placeholderData: (previous) => previous,
  });
  const everyone = term.replace(/^@/, '').length === 0;
  const open = useMutation({
    mutationFn: (handle) => neighbourApi.open(handle),
    onSuccess: (data) => onOpened(data.conversation.id),
    onError: (err) => setError(err.message),
  });

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {!embedded && (
        <div className="p-4 border-b border-stone-100 flex items-center gap-2">
          <button type="button" onClick={onClose} aria-label="Back" className="p-2 -ml-2 rounded-xl hover:bg-stone-100"><ArrowLeft className="w-5 h-5" /></button>
          <h2 className="font-black text-gray-900">Find people</h2>
        </div>
      )}
      <div className="p-4 space-y-2">
        {embedded && (providers ? (
          <div>
            <h2 className="font-black text-gray-900">Other services</h2>
            <p className="text-xs text-stone-500">People who offer a service, like plumbing or repairs. Search by service or name.</p>
          </div>
        ) : (
          <div>
            <h2 className="font-black text-gray-900">Everyone on KitchenLink</h2>
            <p className="text-xs text-stone-500">Pick anyone and send a message. Recently active people first.</p>
          </div>
        ))}
        <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-stone-200 focus-within:border-[#542813]">
          <Search className="w-4 h-4 text-stone-400" />
          <input autoFocus={!embedded} value={q} onChange={(event) => setQ(event.target.value.slice(0, 40))} placeholder={providers ? 'Service or name, e.g. plumber' : 'Name or @username'} aria-label={providers ? 'Service or name' : 'Name or username'} className="flex-1 bg-transparent outline-none text-sm min-w-0" />
        </label>
        <p className="text-[11px] text-stone-500 flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5" /> Phone numbers and emails are never shown.</p>
        {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {term.replace(/^@/, '').length === 1 ? (
          <p className="px-3 text-sm text-stone-400">Type at least 2 letters of a name.</p>
        ) : query.isLoading ? (
          <p className="px-3 text-sm text-stone-400">Searching…</p>
        ) : query.error ? (
          <p className="px-3 text-sm text-red-600">{query.error.message}</p>
        ) : (query.data?.people || []).length === 0 ? (
          <p className="px-3 text-sm text-stone-500">{providers ? (everyone ? 'Nobody offers a service yet.' : 'Nobody offers this yet. Try a post: someone may help.') : everyone ? 'Nobody else is here yet.' : 'Nobody found.'}</p>
        ) : (
          <>
            <ul>
              {query.data.people.map((person) => (
                <li key={person.handle} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-stone-50">
                  <Avatar name={person.display_name} online={person.online} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-gray-900 truncate" data-no-translate>{person.display_name}</span>
                    {person.username && <span className="block text-xs text-stone-500 truncate" data-no-translate>@{person.username}</span>}
                    <ServiceTags services={person.services} />
                  </span>
                  <button type="button" disabled={open.isPending} onClick={() => open.mutate(person.handle)} className="px-3 py-1.5 rounded-xl bg-[#542813] text-white text-xs font-bold disabled:opacity-50">
                    Message
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex justify-between px-3 pt-2">
              {page > 1 ? <button type="button" onClick={() => setPage(page - 1)} className="text-xs font-bold text-[#542813]">Previous</button> : <span />}
              {query.data.meta?.has_more && <button type="button" onClick={() => setPage(page + 1)} className="text-xs font-bold text-[#542813]">More people</button>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Attachment({ attachment, mine }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  const isImage = attachment.type?.startsWith('image/');
  const isVideo = attachment.type?.startsWith('video/');
  const inline = isImage || isVideo;
  useEffect(() => {
    if (!inline) return undefined;
    let revoked = null;
    let live = true;
    neighbourApi.attachmentUrl(attachment.url).then((objectUrl) => {
      revoked = objectUrl;
      if (live) setUrl(objectUrl);
    }).catch(() => live && setFailed(true));
    return () => {
      live = false;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [attachment.url, inline]);

  const download = async () => {
    try {
      const objectUrl = await neighbourApi.attachmentUrl(attachment.url);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = attachment.name || 'file.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
    } catch {
      setFailed(true);
    }
  };

  if (isVideo) {
    if (failed) return <p className="text-xs">This video could not be opened.</p>;
    return url ? (
      <video src={url} controls playsInline preload="metadata" className="rounded-xl max-h-72 w-full max-w-xs mb-1 bg-black" />
    ) : (
      <div className="w-48 h-32 rounded-xl bg-stone-100 animate-pulse mb-1" />
    );
  }
  if (isImage) {
    if (failed) return <p className="text-xs">This photo could not be opened.</p>;
    return url ? (
      <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Photo" className="rounded-xl max-h-64 w-auto mb-1" /></a>
    ) : (
      <div className="w-48 h-32 rounded-xl bg-stone-100 animate-pulse mb-1" />
    );
  }
  return (
    <button type="button" onClick={download} className={`flex items-center gap-2 mb-1 text-left ${mine ? 'text-white' : 'text-gray-900'}`}>
      <FileText className="w-5 h-5 flex-shrink-0" />
      <span className="text-sm font-semibold underline break-all" data-no-translate>{attachment.name}</span>
      {failed && <span className="text-xs">(could not open)</span>}
    </button>
  );
}

function Conversation({ id, onBack, onGroupInfo }) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const [draft, setDraft] = useState('');
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [older, setOlder] = useState([]);
  const [noMoreOlder, setNoMoreOlder] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(null); // { messageId? }
  const endRef = useRef(null);
  const lastTyping = useRef(0);
  const fileInput = useRef(null);

  const query = useQuery({
    queryKey: ['neighbour', 'conversation', id],
    queryFn: () => neighbourApi.conversation(id, { limit: 50 }),
    refetchInterval: 4000,
  });
  const conversation = query.data?.conversation;
  const latest = query.data?.messages || [];
  const messages = useMemo(() => {
    const seen = new Set(latest.map((m) => m.id));
    return [...older.filter((m) => !seen.has(m.id)), ...latest];
  }, [older, latest]);
  const lastId = latest.at(-1)?.id;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [lastId]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['neighbour'] });
  };

  const sendMutation = useMutation({
    mutationFn: () => {
      if (file) {
        const form = new FormData();
        form.append('file', file);
        if (draft.trim()) form.append('body', draft.trim());
        return neighbourApi.sendMessage(id, form);
      }
      return neighbourApi.sendMessage(id, { body: draft.trim() });
    },
    onSuccess: () => {
      setDraft('');
      setFile(null);
      setError('');
      refresh();
    },
    onError: (err) => setError(err.message),
  });

  const loadOlder = async () => {
    const first = messages[0];
    if (!first) return;
    const data = await neighbourApi.conversation(id, { before: first.created_at, limit: 50 });
    setOlder((prev) => [...data.messages, ...prev]);
    if (!data.has_more_before) setNoMoreOlder(true);
  };

  const onType = (value) => {
    setDraft(value.slice(0, MAX_LENGTH));
    if (value && Date.now() - lastTyping.current > 3000) {
      lastTyping.current = Date.now();
      neighbourApi.typing(id).catch(() => {});
    }
  };

  const pickFile = (event) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen) return;
    const problem = checkMedia(chosen, t);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setFile(chosen);
  };

  const action = useMutation({
    mutationFn: (kind) => {
      const handle = conversation?.with?.handle;
      if (kind === 'archive') return neighbourApi.archive(id, !conversation.archived);
      if (kind === 'leave') return neighbourApi.leaveGroup(id);
      if (kind === 'block') return neighbourApi.block(handle);
      return neighbourApi.unblock(handle);
    },
    onSuccess: (_data, kind) => {
      setMenu(false);
      refresh();
      if (kind === 'leave') onBack();
    },
    onError: (err) => setError(err.message),
  });

  const submit = (event) => {
    event.preventDefault();
    if ((!draft.trim() && !file) || sendMutation.isPending) return;
    sendMutation.mutate();
  };

  if (query.isLoading) return <div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-stone-400" /></div>;
  if (query.error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <p className="text-sm text-red-600">{query.error.message}</p>
        <button type="button" onClick={onBack} className="mt-3 text-sm font-bold text-[#542813]">Back</button>
      </div>
    );
  }

  const other = conversation.with || {};
  const isGroup = conversation.category === 'group';
  return (
    <>
      <header className="px-3 sm:px-4 py-3 border-b border-stone-100 flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back" className="md:hidden p-2 -ml-1 rounded-xl hover:bg-stone-100"><ArrowLeft className="w-5 h-5" /></button>
        {isGroup ? (
          <button type="button" onClick={onGroupInfo} className="flex-1 min-w-0 flex items-center gap-3 text-left">
            <Avatar name={conversation.title} group />
            <span className="flex-1 min-w-0">
              <span className="block font-black text-gray-900 truncate" data-no-translate>{conversation.title}</span>
              <span className="block text-xs text-stone-500 truncate">
                {conversation.typing ? <span className="text-emerald-600 font-semibold"><span data-no-translate>{(conversation.typing_names || []).join(', ')}</span> {t('typing…')}</span> : `${conversation.group?.member_count || 0} ${t('people')} · ${t('Tap for group info')}`}
              </span>
            </span>
          </button>
        ) : (
          <>
            <Avatar name={conversation.title} online={other.online} />
            <div className="flex-1 min-w-0">
              <p className="font-black text-gray-900 truncate" data-no-translate>{conversation.title}</p>
              <p className="text-xs text-stone-500 truncate">
                {conversation.typing ? <span className="text-emerald-600 font-semibold">Typing…</span> : other.online ? 'Online' : other.username ? <span data-no-translate>@{other.username}</span> : ''}
              </p>
            </div>
          </>
        )}
        <div className="relative">
          <button type="button" onClick={() => setMenu(!menu)} aria-label="More options" className="p-2 rounded-xl hover:bg-stone-100"><MoreVertical className="w-5 h-5" /></button>
          {menu && (
            <div className="absolute right-0 mt-1 w-56 bg-white rounded-2xl shadow-xl border border-stone-100 py-2 z-20">
              {isGroup && (
                <button type="button" onClick={() => { setMenu(false); onGroupInfo(); }} className="w-full flex items-center gap-2 px-4 py-2 text-sm hover:bg-stone-50">
                  <Info className="w-4 h-4" /> Group info
                </button>
              )}
              <button type="button" onClick={() => action.mutate('archive')} className="w-full flex items-center gap-2 px-4 py-2 text-sm hover:bg-stone-50">
                {conversation.archived ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                {conversation.archived ? 'Move back to inbox' : 'Archive'}
              </button>
              {isGroup && (
                <button type="button" onClick={() => { if (window.confirm(t('Leave this group?'))) action.mutate('leave'); }} className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50">
                  <LogOut className="w-4 h-4" /> Leave group
                </button>
              )}
              {!isGroup && other.handle && (
                <>
                  <button type="button" onClick={() => action.mutate(conversation.blocked_by_me ? 'unblock' : 'block')} className="w-full flex items-center gap-2 px-4 py-2 text-sm hover:bg-stone-50">
                    <Ban className="w-4 h-4" /> {conversation.blocked_by_me ? 'Unblock' : 'Block'}
                  </button>
                  <button type="button" onClick={() => { setMenu(false); setReporting({}); }} className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50">
                    <Flag className="w-4 h-4" /> Report
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 space-y-2 bg-[#fdfaf6]">
        {!noMoreOlder && query.data.has_more_before && older.length === 0 ? (
          <div className="text-center"><button type="button" onClick={loadOlder} className="text-xs font-bold text-[#542813] hover:underline">Load older messages</button></div>
        ) : !noMoreOlder && older.length > 0 ? (
          <div className="text-center"><button type="button" onClick={loadOlder} className="text-xs font-bold text-[#542813] hover:underline">Load older messages</button></div>
        ) : null}
        <p className="mx-auto max-w-md text-center text-[11px] text-stone-500 bg-white border border-stone-200 rounded-xl px-3 py-2">
          Be kind. Never share passwords, payment codes or your PIN.
        </p>
        {messages.length === 0 && <p className="text-center text-sm text-stone-400 pt-6">Say hello 👋</p>}
        {messages.map((message) => message.system ? (
          <p key={message.id} className="mx-auto max-w-sm text-center text-[11px] text-stone-500 bg-stone-100 rounded-full px-3 py-1" data-no-translate>{message.body}</p>
        ) : (
          <div key={message.id} className={`group flex items-end gap-1 ${message.mine ? 'justify-end' : 'justify-start'}`}>
            {!message.mine && (isGroup ? message.author?.handle : other.handle) && (
              <button type="button" onClick={() => setReporting({ messageId: message.id, handle: isGroup ? message.author.handle : undefined, name: message.author?.display_name })} aria-label="Report this message" title="Report this message" className="order-2 opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-stone-300 hover:text-red-500">
                <Flag className="w-3.5 h-3.5" />
              </button>
            )}
            <div
              className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap break-words shadow-sm ${
                message.mine
                  ? 'chat-bubble-mine bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white rounded-br-md'
                  : 'bg-white border border-stone-200 text-gray-900 rounded-bl-md'
              }`}
            >
              {isGroup && !message.mine && message.author && (
                <span className="block text-[11px] font-black text-[#8a5332] mb-0.5" data-no-translate>{message.author.display_name}</span>
              )}
              {message.attachment && <Attachment attachment={message.attachment} mine={message.mine} />}
              {message.body && <span data-no-translate>{message.body}</span>}
              <span className={`flex items-center justify-end gap-1 text-[10px] mt-0.5 ${message.mine ? 'text-white/70' : 'text-stone-400'}`}>
                {timeLabel(message.created_at)}
                {message.mine && (message.status === 'read' ? <CheckCheck className="w-3.5 h-3.5 text-sky-300" aria-label="Read" /> : message.status === 'delivered' ? <CheckCheck className="w-3.5 h-3.5" aria-label="Delivered" /> : <Check className="w-3.5 h-3.5" aria-label="Sent" />)}
              </span>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {conversation.can_send ? (
        <form onSubmit={submit} className="border-t border-stone-100 p-3">
          {error && <p className="text-xs font-semibold text-red-600 mb-2">{error}</p>}
          {file && (
            <div className="mb-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-stone-100 text-xs max-w-full">
              <FileText className="w-4 h-4 flex-shrink-0" />
              <span className="truncate" data-no-translate>{file.name}</span>
              <button type="button" onClick={() => setFile(null)} aria-label="Remove file"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <input ref={fileInput} type="file" accept={FILE_TYPES} className="hidden" onChange={pickFile} />
            <button type="button" onClick={() => fileInput.current?.click()} aria-label="Attach a photo, video or PDF" title="Attach a photo, video or PDF" className="w-11 h-11 rounded-2xl border border-stone-200 flex items-center justify-center text-stone-600 hover:bg-stone-50 flex-shrink-0">
              <Paperclip className="w-4 h-4" />
            </button>
            <textarea
              value={draft}
              onChange={(event) => onType(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) submit(event);
              }}
              rows={1}
              maxLength={MAX_LENGTH}
              placeholder="Write a message…"
              aria-label="Message"
              className="flex-1 min-w-0 resize-none max-h-32 px-3.5 py-2.5 text-sm rounded-2xl border border-stone-200 focus:border-[#542813] outline-none"
            />
            <button type="submit" disabled={(!draft.trim() && !file) || sendMutation.isPending} aria-label="Send message" className="w-11 h-11 rounded-2xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white flex items-center justify-center disabled:opacity-40 flex-shrink-0">
              {sendMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </form>
      ) : (
        <div className="border-t border-stone-100 p-4 text-center text-sm text-stone-500">
          {conversation.cannot_send_reason}
          {conversation.blocked_by_me && (
            <button type="button" onClick={() => action.mutate('unblock')} className="ml-2 font-bold text-[#542813] hover:underline">Unblock</button>
          )}
        </div>
      )}

      {reporting && (
        <ReportDialog
          handle={reporting.handle || other.handle}
          name={reporting.name || conversation.title}
          conversationId={id}
          messageId={reporting.messageId}
          onClose={() => setReporting(null)}
          onDone={() => {
            setReporting(null);
            refresh();
          }}
        />
      )}
    </>
  );
}

function ReportDialog({ handle, name, conversationId, messageId, postId, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [sent, setSent] = useState(false);
  const mutation = useMutation({
    mutationFn: () => neighbourApi.report({
      handle,
      ...(postId ? { post_id: postId } : { conversation_id: conversationId, message_id: messageId || undefined }),
      reason,
      details: details.trim() || undefined,
      block,
    }),
    onSuccess: () => setSent(true),
  });
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4">
        {sent ? (
          <>
            <h3 className="text-lg font-black text-gray-900">Thank you</h3>
            <p className="text-sm text-stone-600">Our team will look at your report. They see only what you reported, not your whole conversation.</p>
            <button type="button" onClick={onDone} className="w-full py-2.5 rounded-xl bg-[#542813] text-white text-sm font-bold">Done</button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-gray-900">{postId ? 'Report this post' : messageId ? 'Report this message' : 'Report'} <span data-no-translate>{messageId || postId ? '' : name}</span></h3>
              <button type="button" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2">
              {REASONS.map((r) => (
                <label key={r.key} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border cursor-pointer ${reason === r.key ? 'border-[#542813] bg-[#fbf6ee]' : 'border-stone-200'}`}>
                  <input type="radio" name="reason" value={r.key} checked={reason === r.key} onChange={() => setReason(r.key)} />
                  <span className="text-sm">{r.label}</span>
                </label>
              ))}
            </div>
            <textarea value={details} onChange={(event) => setDetails(event.target.value.slice(0, 500))} rows={2} placeholder="What happened? (optional)" aria-label="What happened?" className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 outline-none focus:border-[#542813]" />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={block} onChange={(event) => setBlock(event.target.checked)} /> Also block this person
            </label>
            {mutation.error && <p className="text-xs font-semibold text-red-600">{mutation.error.message}</p>}
            <button type="button" disabled={!reason || mutation.isPending} onClick={() => mutation.mutate()} className="w-full py-2.5 rounded-xl bg-red-600 text-white text-sm font-bold disabled:opacity-40">
              {mutation.isPending ? 'Sending…' : 'Send report'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function NeighbourSettings({ onClose }) {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['neighbour', 'me'], queryFn: () => neighbourApi.me() });
  const blocked = useQuery({ queryKey: ['neighbour', 'blocked'], queryFn: () => neighbourApi.blocked() });
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (me.data && !form) {
      const p = me.data.profile;
      setForm({ display_name: p.display_name || '', username: p.username || '', services: (p.services || []).join(', '), discoverable: p.discoverable, show_online: p.show_online });
    }
  }, [me.data, form]);
  const save = useMutation({
    mutationFn: () => neighbourApi.updateMe({ ...form, services: form.services.split(',').map((x) => x.trim()).filter(Boolean) }),
    onSuccess: (data) => {
      setSaved(true);
      queryClient.setQueryData(['neighbour', 'me'], data);
    },
  });
  const unblock = useMutation({
    mutationFn: (handle) => neighbourApi.unblock(handle),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['neighbour'] }),
  });
  const set = (patch) => {
    setSaved(false);
    setForm((prev) => ({ ...prev, ...patch }));
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="p-4 border-b border-stone-100 flex items-center gap-2">
        <button type="button" onClick={onClose} aria-label="Back" className="p-2 -ml-2 rounded-xl hover:bg-stone-100"><ArrowLeft className="w-5 h-5" /></button>
        <h2 className="font-black text-gray-900">My Neighbour settings</h2>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-6 max-w-lg">
        {!form ? (
          <p className="text-sm text-stone-400">Loading…</p>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              save.mutate();
            }}
          >
            {me.data?.profile?.restricted_until && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 rounded-xl px-3 py-2">
                You can&apos;t send messages until {new Date(me.data.profile.restricted_until).toLocaleDateString()}.
              </p>
            )}
            <label className="block">
              <span className="text-xs font-bold text-stone-600">Your name</span>
              <input value={form.display_name} onChange={(event) => set({ display_name: event.target.value.slice(0, 40) })} className="mt-1 w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm outline-none focus:border-[#542813]" />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-stone-600">Username (optional)</span>
              <span className="mt-1 flex items-center px-3 rounded-xl border border-stone-200 focus-within:border-[#542813]">
                <span className="text-stone-400 text-sm">@</span>
                <input value={form.username} onChange={(event) => set({ username: event.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 20) })} placeholder="your_name" className="flex-1 py-2.5 pl-1 text-sm outline-none bg-transparent min-w-0" />
              </span>
            </label>
            <label className="block">
              <span className="text-xs font-bold text-stone-600">Services I offer (optional)</span>
              <input value={form.services} onChange={(event) => set({ services: event.target.value.slice(0, 220) })} placeholder="e.g. Plumbing, Electrician" className="mt-1 w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm outline-none focus:border-[#542813]" />
              <span className="block mt-1 text-[11px] text-stone-500">People find you under &quot;Other services&quot;. Separate several with commas (up to 5).</span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" checked={form.discoverable} onChange={(event) => set({ discoverable: event.target.checked })} />
              <span>
                <span className="block text-sm font-semibold text-gray-900">People can find me by name</span>
                <span className="block text-xs text-stone-500">Off: only people you already talk to can message you.</span>
              </span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" checked={form.show_online} onChange={(event) => set({ show_online: event.target.checked })} />
              <span>
                <span className="block text-sm font-semibold text-gray-900">Show when I&apos;m online</span>
              </span>
            </label>
            {save.error && <p className="text-xs font-semibold text-red-600">{save.error.message}</p>}
            <div className="flex items-center gap-3">
              <button type="submit" disabled={save.isPending} className="px-5 py-2.5 rounded-xl bg-[#542813] text-white text-sm font-bold disabled:opacity-50">
                {save.isPending ? 'Saving…' : 'Save'}
              </button>
              {saved && <span className="text-xs font-semibold text-emerald-700">Saved.</span>}
            </div>
          </form>
        )}

        <div>
          <h3 className="text-sm font-black text-gray-900">Blocked people</h3>
          {(blocked.data?.blocked || []).length === 0 ? (
            <p className="text-xs text-stone-500 mt-1">You haven&apos;t blocked anyone.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {blocked.data.blocked.map((person) => (
                <li key={person.handle} className="flex items-center gap-3 py-1.5">
                  <Avatar name={person.display_name} size="w-8 h-8" />
                  <span className="flex-1 text-sm truncate" data-no-translate>{person.display_name}</span>
                  <button type="button" onClick={() => unblock.mutate(person.handle)} className="text-xs font-bold text-[#542813] hover:underline">Unblock</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------- groups --------------------------------- */

function GroupsList({ selected, onSelect, onNew }) {
  const query = useQuery({
    queryKey: ['neighbour', 'inbox', 'groups'],
    queryFn: () => neighbourApi.inbox({ category: 'group' }),
    refetchInterval: 10000,
  });
  const items = query.data?.conversations || [];
  return (
    <>
      <div className="p-4 border-b border-stone-100 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-black text-gray-900">Groups</h2>
          <p className="text-xs text-stone-500">Talk with several people at once</p>
        </div>
        <button type="button" onClick={onNew} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#542813] text-white text-xs font-bold">
          <UserPlus className="w-4 h-4" /> New group
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {query.isLoading ? (
          <p className="p-6 text-sm text-stone-400">Loading…</p>
        ) : query.error ? (
          <p className="p-6 text-sm text-red-600">{query.error.message}</p>
        ) : items.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-bold text-gray-900">No groups yet</p>
            <p className="text-xs text-stone-500 mt-1">Make one and add people to it.</p>
            <button type="button" onClick={onNew} className="mt-3 text-sm font-bold text-[#542813] hover:underline">New group</button>
          </div>
        ) : (
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => onSelect(item.id)} className={`w-full text-left px-4 py-3 flex items-center gap-3 border-b border-stone-50 hover:bg-stone-50 ${selected === item.id ? 'bg-[#fbf6ee]' : ''}`}>
                  <Avatar name={item.title} group />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2">
                      <span className={`truncate text-sm ${item.unread_count ? 'font-black text-gray-900' : 'font-bold text-gray-800'}`} data-no-translate>{item.title}</span>
                      <span className="ml-auto text-[10px] text-stone-400 flex-shrink-0">{timeLabel(item.last_message_at)}</span>
                    </span>
                    <span className="flex items-center gap-2 mt-0.5">
                      <span className={`truncate text-xs ${item.unread_count ? 'text-gray-900 font-semibold' : 'text-stone-500'}`} data-no-translate>{item.last_message_preview}</span>
                      {item.unread_count > 0 && (
                        <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-[#542813] text-white text-[10px] font-black flex items-center justify-center flex-shrink-0">{item.unread_count}</span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/** Choose people (everyone who can be found, or by name) for a group. */
function PeoplePicker({ chosen, onToggle, exclude = [] }) {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setTerm(q.trim()), 350);
    return () => clearTimeout(timer);
  }, [q]);
  const query = useQuery({
    queryKey: ['neighbour', 'people', 'pick', term],
    queryFn: () => neighbourApi.searchPeople({ q: term || undefined }),
    enabled: term.replace(/^@/, '').length !== 1,
    placeholderData: (previous) => previous,
  });
  const people = (query.data?.people || []).filter((p) => !exclude.includes(p.handle));
  const picked = new Set(chosen.map((p) => p.handle));
  return (
    <div className="space-y-2">
      {chosen.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chosen.map((p) => (
            <button key={p.handle} type="button" onClick={() => onToggle(p)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#542813] text-white text-xs font-bold">
              <span data-no-translate>{p.display_name}</span> <X className="w-3 h-3" />
            </button>
          ))}
        </div>
      )}
      <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-stone-200 focus-within:border-[#542813]">
        <Search className="w-4 h-4 text-stone-400" />
        <input value={q} onChange={(event) => setQ(event.target.value.slice(0, 40))} placeholder="Name or @username" aria-label="Name or username" className="flex-1 bg-transparent outline-none text-sm min-w-0" />
      </label>
      <ul className="max-h-64 overflow-y-auto">
        {query.isLoading ? (
          <li className="px-3 py-2 text-sm text-stone-400">Searching…</li>
        ) : people.length === 0 ? (
          <li className="px-3 py-2 text-sm text-stone-500">Nobody found.</li>
        ) : people.map((person) => (
          <li key={person.handle}>
            <label className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-stone-50 cursor-pointer">
              <input type="checkbox" checked={picked.has(person.handle)} onChange={() => onToggle(person)} />
              <Avatar name={person.display_name} online={person.online} size="w-8 h-8" />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-gray-900 truncate" data-no-translate>{person.display_name}</span>
                {person.username && <span className="block text-xs text-stone-500 truncate" data-no-translate>@{person.username}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

const toggleIn = (list, person) => (list.some((p) => p.handle === person.handle) ? list.filter((p) => p.handle !== person.handle) : [...list, person]);

function NewGroup({ onClose, onCreated }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState([]);
  const [nameMissing, setNameMissing] = useState(false);
  const nameInput = useRef(null);
  const create = useMutation({
    mutationFn: () => neighbourApi.createGroup({ name: name.trim(), handles: chosen.map((p) => p.handle) }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['neighbour'] });
      onCreated(data.conversation.id);
    },
  });
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="p-4 border-b border-stone-100 flex items-center gap-2">
        <button type="button" onClick={onClose} aria-label="Back" className="p-2 -ml-2 rounded-xl hover:bg-stone-100"><ArrowLeft className="w-5 h-5" /></button>
        <h2 className="font-black text-gray-900">New group</h2>
      </div>
      <form
        className="flex-1 overflow-y-auto p-4 space-y-4 max-w-lg"
        onSubmit={(event) => {
          event.preventDefault();
          // Without a name the server refuses the group: say so instead of a dead button.
          if (name.trim().length < 2) {
            setNameMissing(true);
            nameInput.current?.focus();
            return;
          }
          create.mutate();
        }}
      >
        <label className="block">
          <span className="text-xs font-bold text-stone-600">Group name</span>
          <input ref={nameInput} value={name} onChange={(event) => { setName(event.target.value.slice(0, 60)); setNameMissing(false); }} autoFocus placeholder="e.g. Kimironko neighbours" className="mt-1 w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm outline-none focus:border-[#542813]" />
          {nameMissing && <span className="mt-1 block text-xs font-semibold text-red-600">Give the group a name first (2 letters or more).</span>}
        </label>
        <div>
          <p className="text-xs font-bold text-stone-600 mb-1">Add people</p>
          <PeoplePicker chosen={chosen} onToggle={(p) => setChosen((list) => toggleIn(list, p))} />
        </div>
        {create.error && <p className="text-xs font-semibold text-red-600">{create.error.message}</p>}
        <button type="submit" disabled={create.isPending} className="w-full py-2.5 rounded-xl bg-[#542813] text-white text-sm font-bold disabled:opacity-40">
          {create.isPending ? 'Creating…' : chosen.length ? `Create the group (${chosen.length + 1})` : 'Create the group'}
        </button>
      </form>
    </div>
  );
}

function GroupInfo({ id, onClose, onLeft }) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const query = useQuery({ queryKey: ['neighbour', 'groupinfo', id], queryFn: () => neighbourApi.conversation(id, { limit: 1 }) });
  const conversation = query.data?.conversation;
  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState([]);
  const [name, setName] = useState(null);
  const [error, setError] = useState('');
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['neighbour'] });
  const run = useMutation({
    mutationFn: (fn) => fn(),
    onSuccess: () => {
      setError('');
      refresh();
    },
    onError: (err) => setError(err.message),
  });
  if (!conversation) {
    return <div className="flex-1 flex items-center justify-center">{query.error ? <p className="text-sm text-red-600">{query.error.message}</p> : <Loader2 className="w-6 h-6 animate-spin text-stone-400" />}</div>;
  }
  const admin = conversation.group?.i_am_admin;
  const members = conversation.members || [];
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="p-4 border-b border-stone-100 flex items-center gap-2">
        <button type="button" onClick={onClose} aria-label="Back" className="p-2 -ml-2 rounded-xl hover:bg-stone-100"><ArrowLeft className="w-5 h-5" /></button>
        <h2 className="font-black text-gray-900">Group info</h2>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-5 max-w-lg">
        {admin && name !== null ? (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              run.mutate(() => neighbourApi.updateGroup(id, { name: name.trim() }).then(() => setName(null)));
            }}
          >
            <input value={name} onChange={(event) => setName(event.target.value.slice(0, 60))} autoFocus className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-stone-200 text-sm outline-none focus:border-[#542813]" aria-label="Group name" />
            <button type="submit" className="px-3 py-2 rounded-xl bg-[#542813] text-white text-xs font-bold">Save</button>
          </form>
        ) : (
          <div className="flex items-center gap-3">
            <Avatar name={conversation.title} group size="w-12 h-12" />
            <div className="flex-1 min-w-0">
              <p className="font-black text-gray-900 truncate" data-no-translate>{conversation.title}</p>
              <p className="text-xs text-stone-500">{members.length} {t('people')}</p>
            </div>
            {admin && <button type="button" onClick={() => setName(conversation.title)} className="text-xs font-bold text-[#542813] hover:underline">Rename</button>}
          </div>
        )}
        {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

        {admin && (adding ? (
          <div className="space-y-2">
            <p className="text-xs font-bold text-stone-600">Add people</p>
            <PeoplePicker chosen={chosen} onToggle={(p) => setChosen((list) => toggleIn(list, p))} exclude={members.map((m) => m.handle)} />
            <div className="flex gap-2">
              <button type="button" disabled={!chosen.length || run.isPending} onClick={() => run.mutate(() => neighbourApi.addGroupMembers(id, chosen.map((p) => p.handle)).then(() => { setChosen([]); setAdding(false); }))} className="px-4 py-2 rounded-xl bg-[#542813] text-white text-xs font-bold disabled:opacity-40">Add</button>
              <button type="button" onClick={() => { setAdding(false); setChosen([]); }} className="px-4 py-2 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold">Cancel</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-stone-200 text-sm font-bold text-gray-800 hover:bg-stone-50">
            <UserPlus className="w-4 h-4" /> Add people
          </button>
        ))}

        <ul className="space-y-1">
          {members.map((member) => (
            <li key={member.handle || member.display_name} className="flex items-center gap-3 py-1.5">
              <Avatar name={member.display_name} online={member.online} size="w-9 h-9" />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-gray-900 truncate"><span data-no-translate>{member.display_name}</span>{member.me ? ` (${t('you')})` : ''}</span>
                {member.admin && <span className="text-[10px] font-bold uppercase tracking-wide text-[#8a5332]">Admin</span>}
              </span>
              {admin && !member.me && member.handle && (
                <span className="flex items-center gap-1">
                  <button type="button" onClick={() => run.mutate(() => neighbourApi.setGroupAdmin(id, member.handle, !member.admin))} className="text-[11px] font-bold text-[#542813] hover:underline px-1">
                    {member.admin ? 'Remove admin' : 'Make admin'}
                  </button>
                  <button type="button" onClick={() => { if (window.confirm(t('Remove this person from the group?'))) run.mutate(() => neighbourApi.removeGroupMember(id, member.handle)); }} aria-label="Remove from the group" title="Remove from the group" className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50">
                    <UserMinus className="w-4 h-4" />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>

        <button type="button" onClick={() => { if (window.confirm(t('Leave this group?'))) run.mutate(() => neighbourApi.leaveGroup(id).then(onLeft)); }} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-red-200 text-red-700 text-sm font-bold hover:bg-red-50">
          <LogOut className="w-4 h-4" /> Leave group
        </button>
      </div>
    </div>
  );
}

/* --------------------------------- posts --------------------------------- */

function PostComposer({ onPosted }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const [service, setService] = useState('');
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const fileInput = useRef(null);
  const post = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('body', body.trim());
      if (service.trim()) form.append('service', service.trim());
      if (file) form.append('media', file);
      return neighbourApi.createPost(form);
    },
    onSuccess: () => {
      setBody('');
      setService('');
      setFile(null);
      setError('');
      setOpen(false);
      onPosted();
    },
    onError: (err) => setError(err.message),
  });
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-stone-200 text-left text-sm text-stone-500 hover:bg-stone-50">
        <Megaphone className="w-4 h-4 text-[#8a5332]" /> What do you need help with?
      </button>
    );
  }
  return (
    <form
      className="space-y-2 rounded-2xl border border-stone-200 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (body.trim().length >= 3) post.mutate();
      }}
    >
      <textarea value={body} onChange={(event) => setBody(event.target.value.slice(0, 1000))} rows={3} autoFocus placeholder="e.g. I need a plumber in Remera today. Who can help?" aria-label="Your post" className="w-full resize-none px-3 py-2 text-sm rounded-xl border border-stone-200 outline-none focus:border-[#542813]" />
      <input value={service} onChange={(event) => setService(event.target.value.slice(0, 40))} placeholder="Service (optional), e.g. Plumbing" aria-label="Service" className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 outline-none focus:border-[#542813]" />
      {file && (
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-stone-100 text-xs max-w-full">
          <FileText className="w-4 h-4 flex-shrink-0" />
          <span className="truncate" data-no-translate>{file.name}</span>
          <button type="button" onClick={() => setFile(null)} aria-label="Remove file"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      <div className="flex items-center gap-2">
        <input
          ref={fileInput}
          type="file"
          accept={POST_MEDIA_TYPES}
          className="hidden"
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = '';
            if (!chosen) return;
            const problem = checkMedia(chosen, t, { allowPdf: false });
            if (problem) setError(problem);
            else {
              setError('');
              setFile(chosen);
            }
          }}
        />
        <button type="button" onClick={() => fileInput.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 hover:bg-stone-50">
          <ImagePlus className="w-4 h-4" /> Photo or video
        </button>
        <button type="button" onClick={() => setOpen(false)} className="ml-auto px-3 py-2 rounded-xl text-xs font-bold text-stone-600">Cancel</button>
        <button type="submit" disabled={body.trim().length < 3 || post.isPending} className="px-4 py-2 rounded-xl bg-[#542813] text-white text-xs font-bold disabled:opacity-40">
          {post.isPending ? 'Posting…' : 'Post'}
        </button>
      </div>
    </form>
  );
}

function PostCard({ post, onMessage, onChanged, startOpen = false }) {
  const { t } = useLanguage();
  const [reporting, setReporting] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(startOpen);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ body: post.body, service: post.service || '' });
  const [editError, setEditError] = useState('');
  const count = post.comment_count || 0;
  const remove = useMutation({ mutationFn: () => neighbourApi.deletePost(post.id), onSuccess: onChanged });
  const save = useMutation({
    mutationFn: () => neighbourApi.updatePost(post.id, { body: draft.body.trim(), service: draft.service.trim() }),
    onSuccess: () => { setEditing(false); setEditError(''); onChanged(); },
    onError: (err) => setEditError(err.message),
  });
  const startEdit = () => { setDraft({ body: post.body, service: post.service || '' }); setEditError(''); setEditing(true); };
  return (
    <li className="px-4 py-3 border-b border-stone-100">
      <div className="flex items-center gap-2">
        <Avatar name={post.author.display_name} online={post.author.online} size="w-8 h-8" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold text-gray-900 truncate" data-no-translate>{post.author.display_name}</span>
          <span className="block text-[10px] text-stone-400">{timeLabel(post.created_at)}{post.edited_at && <> · <span>Edited</span></>}</span>
        </span>
        {post.service && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#fbf3e8] text-[#8a5332] text-[10px] font-bold max-w-[40%] truncate" data-no-translate>
            <Wrench className="w-2.5 h-2.5 flex-shrink-0" /> {post.service}
          </span>
        )}
      </div>
      {editing ? (
        <form
          className="mt-2 space-y-2"
          data-testid="post-edit"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.body.trim().length >= 3 && !save.isPending) save.mutate();
          }}
        >
          <textarea value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value.slice(0, 1000) })} rows={3} autoFocus aria-label="Your post" className="w-full resize-none px-3 py-2 text-sm rounded-xl border border-stone-200 outline-none focus:border-[#542813]" />
          <input value={draft.service} onChange={(event) => setDraft({ ...draft, service: event.target.value.slice(0, 40) })} placeholder="Service (optional), e.g. Plumbing" aria-label="Service" className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 outline-none focus:border-[#542813]" />
          {editError && <p className="text-xs font-semibold text-red-600">{editError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="px-3 py-2 rounded-xl text-xs font-bold text-stone-600">Cancel</button>
            <button type="submit" disabled={draft.body.trim().length < 3 || save.isPending} className="px-4 py-2 rounded-xl bg-[#542813] text-white text-xs font-bold disabled:opacity-40">
              {save.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-2 text-sm text-gray-800 whitespace-pre-wrap break-words" data-no-translate>{post.body}</p>
      )}
      {post.media && <div className="mt-2"><Attachment attachment={{ url: post.media.url, type: post.media.type, name: post.media.kind === 'video' ? 'Video' : 'Photo' }} /></div>}
      <div className="mt-2 flex items-center gap-2">
        <button type="button" data-testid="post-comments-toggle" aria-expanded={commentsOpen} onClick={() => setCommentsOpen((v) => !v)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 hover:bg-stone-50">
          <MessageCircle className="w-3.5 h-3.5" /> {count === 0 ? 'Comment' : count === 1 ? '1 comment' : `${count} comments`}
        </button>
        {post.mine && !editing && (
          <button type="button" data-testid="post-edit-button" onClick={startEdit} className="inline-flex items-center gap-1 text-xs font-bold text-stone-500 hover:text-[#542813]">
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
        )}
        {post.mine ? (
          <button type="button" disabled={remove.isPending} onClick={() => { if (window.confirm(t('Delete this post?'))) remove.mutate(); }} className="inline-flex items-center gap-1 text-xs font-bold text-stone-500 hover:text-red-600">
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        ) : (
          <>
            <button type="button" onClick={() => onMessage(post.author.handle)} disabled={!post.author.handle} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#542813] text-white text-xs font-bold disabled:opacity-40">
              <MessageCircle className="w-3.5 h-3.5" /> Message
            </button>
            <button type="button" onClick={() => setReporting(true)} aria-label="Report this post" title="Report this post" className="ml-auto p-1.5 text-stone-300 hover:text-red-500">
              <Flag className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
      {commentsOpen && <PostComments post={post} onMessage={onMessage} />}
      {reporting && (
        <ReportDialog handle={post.author.handle} name={post.author.display_name} postId={post.id} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onChanged(); }} />
      )}
    </li>
  );
}

/** One comment or reply: name (and "Author" for the poster), the text, Reply, Message and Delete. */
function CommentRow({ comment, onReply, onMessage, onDelete, deleting, reply = false }) {
  const { t } = useLanguage();
  return (
    <div className={`flex gap-2 ${reply ? 'mt-2' : ''}`} data-testid={reply ? 'post-reply' : 'post-comment'}>
      <Avatar name={comment.author.display_name} online={comment.author.online} size={reply ? 'w-6 h-6' : 'w-7 h-7'} />
      <div className="flex-1 min-w-0">
        <div className="rounded-2xl bg-stone-100 px-3 py-2">
          <p className="text-xs font-bold text-gray-900 flex items-center gap-1.5 min-w-0">
            <span className="truncate" data-no-translate>{comment.author.display_name}</span>
            {comment.by_post_author && <span className="flex-shrink-0 px-1.5 rounded-full bg-[#542813] text-white text-[9px] font-black uppercase tracking-wide">Author</span>}
          </p>
          <p className="text-sm text-gray-800 whitespace-pre-wrap break-words" data-no-translate>{comment.body}</p>
        </div>
        <div className="mt-0.5 px-2 flex items-center gap-3 text-[11px] font-bold text-stone-500">
          <span className="font-normal text-stone-400">{timeLabel(comment.created_at)}</span>
          <button type="button" onClick={() => onReply(comment)} className="hover:text-[#542813]">Reply</button>
          {!comment.mine && comment.author.handle && (
            <button type="button" onClick={() => onMessage(comment.author.handle)} className="inline-flex items-center gap-1 hover:text-[#542813]">
              <MessageCircle className="w-3 h-3" /> Message
            </button>
          )}
          {comment.can_delete && (
            <button type="button" disabled={deleting} onClick={() => { if (window.confirm(t('Delete this comment?'))) onDelete(comment); }} className="hover:text-red-600">Delete</button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Comments under a post: anyone comments, anyone replies; Message opens a chat with that person. */
function PostComments({ post, onMessage }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const input = useRef(null);
  const query = useQuery({
    queryKey: ['neighbour', 'post-comments', post.id, page],
    queryFn: () => neighbourApi.postComments(post.id, { page }),
    refetchInterval: 15000,
    placeholderData: (previous) => previous,
  });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['neighbour', 'post-comments', post.id] });
    queryClient.invalidateQueries({ queryKey: ['neighbour', 'posts'] });
  };
  const add = useMutation({
    mutationFn: () => neighbourApi.addPostComment(post.id, { body: text.trim(), ...(replyTo ? { parent_id: replyTo.id } : {}) }),
    onSuccess: () => { setText(''); setReplyTo(null); setError(''); refresh(); },
    onError: (err) => setError(err.message),
  });
  const remove = useMutation({
    mutationFn: (comment) => neighbourApi.deletePostComment(post.id, comment.id),
    onSuccess: refresh,
    onError: (err) => setError(err.message),
  });
  const comments = query.data?.comments || [];
  const meta = query.data?.meta;
  const reply = (comment) => {
    setReplyTo(comment);
    setTimeout(() => input.current?.focus(), 0);
  };
  return (
    <div className="mt-3 pl-1 space-y-3" data-testid="post-comments">
      {query.isLoading ? (
        <p className="text-xs text-stone-400">Loading…</p>
      ) : query.error ? (
        <p className="text-xs text-red-600">{query.error.message}</p>
      ) : comments.length === 0 ? (
        <p className="text-xs text-stone-500">No comments yet. Be the first to comment.</p>
      ) : (
        <>
          {page > 1 && <button type="button" onClick={() => setPage(page - 1)} className="text-xs font-bold text-[#542813]">Earlier comments</button>}
          {comments.map((comment) => (
            <div key={comment.id}>
              <CommentRow comment={comment} onReply={reply} onMessage={onMessage} onDelete={(c) => remove.mutate(c)} deleting={remove.isPending} />
              {(comment.replies || []).length > 0 && (
                <div className="ml-9">
                  {comment.replies.map((r) => (
                    <CommentRow key={r.id} reply comment={r} onReply={reply} onMessage={onMessage} onDelete={(c) => remove.mutate(c)} deleting={remove.isPending} />
                  ))}
                </div>
              )}
            </div>
          ))}
          {meta && page * meta.limit < meta.total && <button type="button" onClick={() => setPage(page + 1)} className="text-xs font-bold text-[#542813]">More comments</button>}
        </>
      )}
      <form
        className="space-y-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim() && !add.isPending) add.mutate();
        }}
      >
        {replyTo && (
          <p className="flex items-center gap-1.5 text-[11px] text-stone-500">
            <CornerDownRight className="w-3 h-3" /> Replying to <span className="font-bold text-stone-700" data-no-translate>{replyTo.author.display_name}</span>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="p-0.5 text-stone-400 hover:text-stone-700"><X className="w-3 h-3" /></button>
          </p>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={input}
            value={text}
            rows={1}
            onChange={(event) => setText(event.target.value.slice(0, 500))}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                if (text.trim() && !add.isPending) add.mutate();
              }
            }}
            placeholder={replyTo ? 'Write a reply…' : 'Write a comment…'}
            aria-label={replyTo ? 'Write a reply…' : 'Write a comment…'}
            className="flex-1 min-w-0 resize-none px-3 py-2 text-sm rounded-2xl border border-stone-200 outline-none focus:border-[#542813]"
          />
          <button type="submit" disabled={!text.trim() || add.isPending} aria-label="Send comment" className="p-2.5 rounded-full bg-[#542813] text-white disabled:opacity-40">
            {add.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
        {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      </form>
    </div>
  );
}

function PostsFeed({ onOpened, focusPost = '' }) {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);
  const query = useQuery({
    queryKey: ['neighbour', 'posts', term, mine, page],
    queryFn: () => neighbourApi.posts({ q: term || undefined, mine: mine ? 1 : undefined, page }),
    refetchInterval: 30000,
    placeholderData: (previous) => previous,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['neighbour', 'posts'] });
  const open = useMutation({
    mutationFn: (handle) => neighbourApi.open(handle),
    onSuccess: (data) => onOpened(data.conversation.id),
    onError: (err) => setError(err.message),
  });
  const posts = query.data?.posts || [];
  const meta = query.data?.meta;
  return (
    <>
      <div className="p-4 border-b border-stone-100 space-y-3">
        <div>
          <h2 className="text-xl font-black text-gray-900">Posts</h2>
          <p className="text-xs text-stone-500">Ask for a service. Anyone who can help sends you a message.</p>
        </div>
        <PostComposer onPosted={() => { setMine(false); refresh(); }} />
        <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-stone-200 focus-within:border-[#542813]">
          <Search className="w-4 h-4 text-stone-400" />
          <input value={q} onChange={(event) => setQ(event.target.value.slice(0, 60))} placeholder="Search posts" aria-label="Search posts" className="flex-1 bg-transparent outline-none text-sm min-w-0" />
        </label>
        <div className="flex gap-1.5">
          {[[false, 'All posts'], [true, 'My posts']].map(([value, label]) => (
            <button key={label} type="button" onClick={() => { setMine(value); setPage(1); }} className={`px-3 py-1 rounded-full text-xs font-bold ${mine === value ? 'bg-[#542813] text-white' : 'bg-stone-100 text-stone-600'}`}>{label}</button>
          ))}
        </div>
        {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      </div>
      <div className="flex-1 overflow-y-auto">
        {query.isLoading ? (
          <p className="p-6 text-sm text-stone-400">Loading…</p>
        ) : query.error ? (
          <p className="p-6 text-sm text-red-600">{query.error.message}</p>
        ) : posts.length === 0 ? (
          <p className="p-8 text-center text-sm text-stone-500">{mine ? 'You have not posted yet.' : 'No posts yet. Be the first to ask.'}</p>
        ) : (
          <>
            <ul>
              {posts.map((post) => <PostCard key={post.id} post={post} startOpen={post.id === focusPost} onMessage={(handle) => open.mutate(handle)} onChanged={refresh} />)}
            </ul>
            <div className="flex justify-between px-4 py-3">
              {page > 1 ? <button type="button" onClick={() => setPage(page - 1)} className="text-xs font-bold text-[#542813]">Newer posts</button> : <span />}
              {meta && page * meta.limit < meta.total && <button type="button" onClick={() => setPage(page + 1)} className="text-xs font-bold text-[#542813]">Older posts</button>}
            </div>
          </>
        )}
      </div>
    </>
  );
}
