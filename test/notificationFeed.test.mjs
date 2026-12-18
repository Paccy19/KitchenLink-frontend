// The bell's merge of team notifications and kitchen notifications, and the
// cache update after reading (src/utils/notificationFeed.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountItem, bellUnread, mergeFeed, readInList } from '../src/utils/notificationFeed.js';

const team = [
  { id: 't3', kind: 'alert', title: 'Low on milk', read: false, createdAt: '2026-12-18T10:03:00Z' },
  { id: 't2', kind: 'message', title: 'Meeting at 4', read: true, createdAt: '2026-12-18T10:01:00Z' },
];
const account = [
  accountItem({ id: 'a2', type: 'order_placed', title: 'New order', body: 'KL-1', read: false, created_at: '2026-12-18T10:02:00Z' }, '/vendor-dashboard/orders?order=1'),
  accountItem({ id: 'a1', type: 'payout_update', title: 'Payout sent', body: 'RWF 10,000', read: true, created_at: '2026-12-18T09:00:00Z' }, '/vendor-dashboard/wallet'),
];

test('both lists as one, newest first, each item knowing where it came from', () => {
  const items = mergeFeed(team, account);
  assert.deepEqual(items.map((n) => `${n.source}:${n.id}`), ['team:t3', 'account:a2', 'team:t2', 'account:a1']);
  assert.equal(items[1].link, '/vendor-dashboard/orders?order=1');
  assert.equal(items[1].alertType, 'order_placed');
});

test('filters: messages are the team\'s messages; alerts include the kitchen notifications', () => {
  assert.deepEqual(mergeFeed(team, account, { filter: 'messages' }).map((n) => n.id), ['t2']);
  assert.deepEqual(mergeFeed(team, account, { filter: 'alerts' }).map((n) => n.id), ['t3', 'a2', 'a1']);
});

test('the limit keeps the newest', () => {
  assert.deepEqual(mergeFeed(team, account, { limit: 2 }).map((n) => n.id), ['t3', 'a2']);
});

test('the bell counts both lists', () => {
  assert.equal(bellUnread(3, 2), 5);
  assert.equal(bellUnread(undefined, 0), 0);
  assert.equal(bellUnread(-1, 'x'), 0);
});

test('reading one item or all updates the cached list and its unread count', () => {
  const data = { items: [{ id: '1', read: false }, { id: '2', read: false }, { id: '3', read: true }], unread_count: 2 };
  const one = readInList(data, '1');
  assert.deepEqual(one.items.map((n) => n.read), [true, false, true]);
  assert.equal(one.unread_count, 1);
  assert.equal(readInList(one, '1'), one, 'reading again changes nothing');
  const all = readInList(data, null);
  assert.ok(all.items.every((n) => n.read));
  assert.equal(all.unread_count, 0);
  assert.equal(readInList(undefined, '1'), undefined);
});
