import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  ExternalLink,
  FileText,
  Flag,
  Loader2,
  MessageCircle,
  MoreVertical,
  Paperclip,
  Search,
  Send,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { neighbourApi, neighbourToken } from '../api/neighbourApi';
import { useLanguage } from '../i18n/LanguageContext';

/**
 * My Neighbour: messages between people on KitchenLink, whatever their role.
 * The inbox lists direct chats and, as links, the person's other
 * conversations (kitchen chats, big events, taxi rides, support). No sockets:
 * an open chat refreshes every 4 seconds and the inbox every 10.
 */
const MAX_LENGTH = 1000;
const MAX_FILE_MB = 10;
const FILE_TYPES = 'image/jpeg,image/png,image/webp,application/pdf';
const CATEGORIES = [
  { key: '', label: 'All' },
  { key: 'direct', label: 'People' },
  { key: 'order', label: 'Kitchens' },
  { key: 'event', label: 'Big events' },
  { key: 'taxi', label: 'Taxi' },
  { key: 'support', label: 'Support' },
];
const CATEGORY_LABEL = { direct: 'Person', order: 'Kitchen', event: 'Big event', taxi: 'Taxi', support: 'Support' };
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

function Avatar({ name, online, size = 'w-10 h-10' }) {
  return (
    <span className={`relative ${size} flex-shrink-0 rounded-full bg-[#542813] text-white text-xs font-black flex items-center justify-center`}>
      {initials(name)}
      {online && <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white" aria-label="Online" />}
    </span>
  );
}

export default function NeighbourPage() {
  const [params, setParams] = useSearchParams();
  const selected = params.get('c') || '';
  const signedIn = Boolean(neighbourToken());
  const [panel, setPanel] = useState(null); // 'find' | 'settings' | null
  // The list on the left: your chats, or everyone on KitchenLink to pick from.
  const [tab, setTab] = useState('chats');
  const autoSwitched = useRef(false);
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
            {[['chats', 'Chats', MessageCircle], ['people', 'Everyone', Users]].map(([key, label, Icon]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => { autoSwitched.current = true; setTab(key); }} className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-bold ${tab === key ? 'bg-[#542813] text-white' : 'text-stone-600 hover:bg-stone-100'}`}>
                <Icon className="w-4 h-4" /> {label}
              </button>
            ))}
          </div>
          {tab === 'people' ? (
            <FindPeople embedded onOpened={select} />
          ) : (
            <Inbox selected={selected} onSelect={select} onFind={() => setTab('people')} onSettings={() => setPanel('settings')} onEmpty={onInboxEmpty} />
          )}
        </aside>
        <section className={`${selected || panel ? 'flex' : 'hidden md:flex'} flex-1 flex-col min-w-0`}>
          {panel === 'find' ? (
            <FindPeople onClose={() => setPanel(null)} onOpened={select} />
          ) : panel === 'settings' ? (
            <NeighbourSettings onClose={() => setPanel(null)} />
          ) : selected ? (
            <Conversation key={selected} id={selected} onBack={() => select('')} />
          ) : tab === 'chats' ? (
            // Wide screens: everyone on KitchenLink beside your chats.
            <FindPeople embedded onOpened={select} />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <MessageCircle className="w-10 h-10 text-stone-300" />
              <p className="mt-3 font-bold text-gray-900">Choose a conversation</p>
              <p className="text-sm text-stone-500 mt-1">Or find someone to message.</p>
              <button type="button" onClick={() => setPanel('find')} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#542813] text-white text-sm font-bold">
                <UserPlus className="w-4 h-4" /> Find people
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Inbox({ selected, onSelect, onFind, onSettings, onEmpty }) {
  const [filter, setFilter] = useState('all');
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ['neighbour', 'inbox', filter, category, q],
    queryFn: () => neighbourApi.inbox({ filter, category: category || undefined, q: q.trim() || undefined }),
    refetchInterval: 10000,
  });
  const items = query.data?.conversations || [];
  const noChatsAtAll = query.isSuccess && items.length === 0 && filter === 'all' && !category && !q.trim();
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
        <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-stone-200 focus-within:border-[#542813]">
          <Search className="w-4 h-4 text-stone-400" />
          <input value={q} onChange={(event) => setQ(event.target.value.slice(0, 60))} placeholder="Search conversations" aria-label="Search conversations" className="flex-1 bg-transparent outline-none text-sm min-w-0" />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {[['all', 'All'], ['unread', 'Unread'], ['archived', 'Archived']].map(([key, label]) => (
            <button key={key} type="button" onClick={() => setFilter(key)} className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap ${filter === key ? 'bg-[#542813] text-white' : 'bg-stone-100 text-stone-600'}`}>
              {label}
            </button>
          ))}
          <span className="basis-full h-0" aria-hidden="true" />
          {CATEGORIES.map((c) => (
            <button key={c.key || 'all-cat'} type="button" onClick={() => setCategory(c.key)} className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap ${category === c.key ? 'bg-[#8a5332] text-white' : 'bg-stone-50 text-stone-500 border border-stone-200'}`}>
              {c.label}
            </button>
          ))}
        </div>
      </div>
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
                  <Avatar name={item.title} online={item.with?.online} />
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
    </>
  );
}

function FindPeople({ onClose, onOpened, embedded = false }) {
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
    queryKey: ['neighbour', 'people', term, page],
    // No name typed: everyone who can be found, most recently active first.
    queryFn: () => neighbourApi.searchPeople({ q: term || undefined, page }),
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
        {embedded && (
          <div>
            <h2 className="font-black text-gray-900">Everyone on KitchenLink</h2>
            <p className="text-xs text-stone-500">Pick anyone and send a message. Recently active people first.</p>
          </div>
        )}
        <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-stone-200 focus-within:border-[#542813]">
          <Search className="w-4 h-4 text-stone-400" />
          <input autoFocus={!embedded} value={q} onChange={(event) => setQ(event.target.value.slice(0, 40))} placeholder="Name or @username" aria-label="Name or username" className="flex-1 bg-transparent outline-none text-sm min-w-0" />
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
          <p className="px-3 text-sm text-stone-500">{everyone ? 'Nobody else is here yet.' : 'Nobody found.'}</p>
        ) : (
          <>
            <ul>
              {query.data.people.map((person) => (
                <li key={person.handle} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-stone-50">
                  <Avatar name={person.display_name} online={person.online} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-gray-900 truncate" data-no-translate>{person.display_name}</span>
                    {person.username && <span className="block text-xs text-stone-500 truncate" data-no-translate>@{person.username}</span>}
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
  useEffect(() => {
    if (!isImage) return undefined;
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
  }, [attachment.url, isImage]);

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

function Conversation({ id, onBack }) {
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
    if (!FILE_TYPES.split(',').includes(chosen.type)) {
      setError(t('Send a photo (JPG, PNG, WebP) or a PDF.'));
      return;
    }
    if (chosen.size > MAX_FILE_MB * 1024 * 1024) {
      setError(t('Files can be at most 10 MB.'));
      return;
    }
    setError('');
    setFile(chosen);
  };

  const action = useMutation({
    mutationFn: (kind) => {
      const handle = conversation?.with?.handle;
      if (kind === 'archive') return neighbourApi.archive(id, !conversation.archived);
      if (kind === 'block') return neighbourApi.block(handle);
      return neighbourApi.unblock(handle);
    },
    onSuccess: () => {
      setMenu(false);
      refresh();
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
  return (
    <>
      <header className="px-3 sm:px-4 py-3 border-b border-stone-100 flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back" className="md:hidden p-2 -ml-1 rounded-xl hover:bg-stone-100"><ArrowLeft className="w-5 h-5" /></button>
        <Avatar name={conversation.title} online={other.online} />
        <div className="flex-1 min-w-0">
          <p className="font-black text-gray-900 truncate" data-no-translate>{conversation.title}</p>
          <p className="text-xs text-stone-500 truncate">
            {conversation.typing ? <span className="text-emerald-600 font-semibold">Typing…</span> : other.online ? 'Online' : other.username ? <span data-no-translate>@{other.username}</span> : ''}
          </p>
        </div>
        <div className="relative">
          <button type="button" onClick={() => setMenu(!menu)} aria-label="More options" className="p-2 rounded-xl hover:bg-stone-100"><MoreVertical className="w-5 h-5" /></button>
          {menu && (
            <div className="absolute right-0 mt-1 w-56 bg-white rounded-2xl shadow-xl border border-stone-100 py-2 z-20">
              <button type="button" onClick={() => action.mutate('archive')} className="w-full flex items-center gap-2 px-4 py-2 text-sm hover:bg-stone-50">
                {conversation.archived ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                {conversation.archived ? 'Move back to inbox' : 'Archive'}
              </button>
              {other.handle && (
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
        {messages.map((message) => (
          <div key={message.id} className={`group flex items-end gap-1 ${message.mine ? 'justify-end' : 'justify-start'}`}>
            {!message.mine && other.handle && (
              <button type="button" onClick={() => setReporting({ messageId: message.id })} aria-label="Report this message" title="Report this message" className="order-2 opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-stone-300 hover:text-red-500">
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
            <button type="button" onClick={() => fileInput.current?.click()} aria-label="Attach a photo or PDF" title="Attach a photo or PDF" className="w-11 h-11 rounded-2xl border border-stone-200 flex items-center justify-center text-stone-600 hover:bg-stone-50 flex-shrink-0">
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
          handle={other.handle}
          name={conversation.title}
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

function ReportDialog({ handle, name, conversationId, messageId, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [sent, setSent] = useState(false);
  const mutation = useMutation({
    mutationFn: () => neighbourApi.report({ handle, conversation_id: conversationId, message_id: messageId || undefined, reason, details: details.trim() || undefined, block }),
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
              <h3 className="text-lg font-black text-gray-900">{messageId ? 'Report this message' : 'Report'} <span data-no-translate>{messageId ? '' : name}</span></h3>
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
      setForm({ display_name: p.display_name || '', username: p.username || '', discoverable: p.discoverable, show_online: p.show_online });
    }
  }, [me.data, form]);
  const save = useMutation({
    mutationFn: () => neighbourApi.updateMe(form),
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
