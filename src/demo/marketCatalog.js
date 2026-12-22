/**
 * Demo MARKETPLACE catalogue (backend marketCatalogService): a small global
 * category tree, reusable attributes and category templates (inherited down
 * the tree), shops' category requests, and the catalogue part of shop
 * products (specs, option combinations, what customers type in).
 */
const COLOURS = [['Black', '#111111'], ['White', '#ffffff'], ['Blue', '#1e5bd8'], ['Red', '#d32f2f'], ['Gold', '#d4af37'], ['Silver', '#c0c0c0']];
const ATTRIBUTES = [
  { slug: 'brand', name: 'Brand', type: 'text', filterable: true, searchable: true },
  { slug: 'model', name: 'Model', type: 'text', searchable: true },
  { slug: 'colour', name: 'Colour', type: 'color', options: COLOURS.map(([value, hex]) => ({ value, hex })), filterable: true, variation_eligible: true },
  { slug: 'size', name: 'Size', type: 'select', options: ['S', 'M', 'L', 'XL'].map((value) => ({ value })), filterable: true, variation_eligible: true },
  { slug: 'storage', name: 'Storage', type: 'select', options: ['64GB', '128GB', '256GB'].map((value) => ({ value })), filterable: true, variation_eligible: true },
  { slug: 'operating-system', name: 'Operating system', type: 'select', options: ['Android', 'iOS', 'Other'].map((value) => ({ value })), filterable: true },
  { slug: 'screen-size', name: 'Screen size', type: 'measurement', units: ['inches'], filterable: true },
  { slug: 'material', name: 'Material', type: 'select', options: ['Cotton', 'Leather', 'Wood', 'Metal'].map((value) => ({ value })), filterable: true },
  { slug: 'engraving', name: 'Engraving text', type: 'text', max_length: 40, customization: true, visible: false },
];
const TREE = [
  ['Electronics & Technology', [['Phones and Accessories', [['operating-system', 'spec'], ['screen-size', 'spec'], ['storage', 'variation'], ['colour', 'variation']]], 'Laptops and Computers'], [['brand', 'spec', true], ['model', 'spec']]],
  ['Fashion & Clothing', ["Men's Clothing", "Women's Clothing"], [['brand', 'spec'], ['material', 'spec'], ['colour', 'variation'], ['size', 'variation']]],
  ['Bags, Luggage & Accessories', [['Jewelry', [['engraving', 'customization']]], 'Watches'], [['brand', 'spec'], ['colour', 'variation']]],
  ['Food, Groceries & Beverages', ['Fresh Produce', 'Beverages'], [['brand', 'spec']]],
];
const slugify = (s) => String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function marketCatalog({ getState, fail, nextId, nowIso }) {
  const db = () => {
    const state = getState();
    if (!state.marketCatalog) {
      const attributes = ATTRIBUTES.map((a, i) => ({ id: `mattr-${i + 1}`, description: '', options: [], units: [], min: null, max: null, max_length: null, filterable: false, searchable: false, visible: true, comparable: false, variation_eligible: false, customization: false, status: 'active', ...a }));
      const bySlug = (slug) => attributes.find((a) => a.slug === slug);
      const entries = (list = []) => list.map(([slug, role, required], i) => ({ attribute_id: bySlug(slug).id, role, required: Boolean(required), sort_order: i, disabled: false }));
      const categories = [];
      TREE.forEach(([name, children, tpl], i) => {
        const root = { id: `mcat-${categories.length + 1}`, name, slug: slugify(name), parent_id: null, path: [], depth: 0, sort_order: i, status: 'active', description: '', image_url: '', icon: '', seo: { title: '', description: '' }, template_version: 1, attributes: entries(tpl) };
        categories.push(root);
        children.forEach((child, j) => {
          const [childName, childTpl] = Array.isArray(child) ? child : [child, []];
          categories.push({ id: `mcat-${categories.length + 1}`, name: childName, slug: slugify(childName), parent_id: root.id, path: [root.id], depth: 1, sort_order: j, status: 'active', description: '', image_url: '', icon: '', seo: { title: '', description: '' }, template_version: 1, attributes: entries(childTpl) });
        });
      });
      state.marketCatalog = { attributes, categories, requests: [] };
    }
    return state.marketCatalog;
  };
  const find = (key) => db().categories.find((c) => c.id === key || c.slug === key) || fail(404, 'Category not found.', 'CATEGORY_NOT_FOUND');
  const attr = (id) => db().attributes.find((a) => a.id === id);
  const effective = (c, withDisabled = false) => {
    const chain = [...c.path.map((id) => db().categories.find((x) => x.id === id)).filter(Boolean), c];
    const merged = new Map();
    chain.forEach((cat, level) => cat.attributes.forEach((e) => merged.set(e.attribute_id, { ...(merged.get(e.attribute_id) || {}), ...e, level })));
    return [...merged.values()].filter((e) => attr(e.attribute_id)?.status === 'active' && (withDisabled || !e.disabled)).map((e) => {
      const a = attr(e.attribute_id);
      return { attribute: a, role: e.role || 'spec', required: Boolean(e.required), sort_order: e.sort_order || 0, default_value: e.default_value ?? null, options: e.options?.length ? e.options : null, filterable: e.filterable ?? a.filterable, visible: e.visible ?? a.visible, disabled: Boolean(e.disabled), inherited: e.level < chain.length - 1, own: c.attributes.some((x) => x.attribute_id === e.attribute_id) };
    });
  };
  const products = () => getState().moduleData?.products || [];
  const view = (c) => {
    const ids = new Set([c.id, ...db().categories.filter((x) => x.path.includes(c.id)).map((x) => x.id)]);
    return { id: c.id, name: c.name, slug: c.slug, description: c.description, image_url: c.image_url, icon: c.icon, parent_id: c.parent_id, depth: c.depth, sort_order: c.sort_order, status: c.status, seo: c.seo, template_version: c.template_version, product_count: products().filter((p) => p.status === 'published' && ids.has(p.market_category_id)).length };
  };
  const tree = (activeOnly) => {
    const list = db().categories.filter((c) => !activeOnly || (c.status === 'active' && c.path.every((id) => find(id).status === 'active'))).sort((a, b) => a.sort_order - b.sort_order);
    const nest = (parent) => list.filter((c) => c.parent_id === parent).map((c) => ({ ...view(c), children: nest(c.id) }));
    return { categories: nest(null) };
  };
  const filtersOf = (c) => effective(c).filter((e) => e.filterable && e.role !== 'customization').map((e) => ({ slug: e.attribute.slug, name: e.attribute.name, type: e.attribute.type, options: (e.options || e.attribute.options.map((o) => o.value)).map((value) => ({ value, hex: e.attribute.options.find((o) => o.value === value)?.hex || '' })), units: e.attribute.units }));
  const reqView = (r) => ({ ...r, parent: r.parent_id ? { id: r.parent_id, name: find(r.parent_id).name } : null, category: r.category_id ? { id: r.category_id, name: find(r.category_id).name, slug: find(r.category_id).slug } : null });

  /** The catalogue fields of a product being saved (lenient: the demo only keeps what was sent). */
  const apply = (product, b) => {
    if (b.market_category_id === undefined && b.specs === undefined) return;
    const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
    if (!b.market_category_id) {
      delete product.market_category_id; delete product.specs; delete product.customizations;
      return;
    }
    const c = find(String(b.market_category_id));
    const template = effective(c);
    const specs = parse(b.specs) || {};
    if (b.status === 'published' || product.status === 'published') {
      const missing = template.find((e) => e.role === 'spec' && e.required && (specs[e.attribute.slug] === undefined || specs[e.attribute.slug] === ''));
      if (missing) fail(400, `Fill in ${missing.attribute.name} before showing it in the store.`, 'VALIDATION_ERROR', { [`specs.${missing.attribute.slug}`]: 'required' });
    }
    const custom = (parse(b.customizations) || []).filter((slug) => template.some((e) => e.role === 'customization' && e.attribute.slug === slug));
    Object.assign(product, { market_category_id: c.id, specs, customizations: custom });
  };
  const describe = (p) => {
    if (!p.market_category_id) return null;
    const c = db().categories.find((x) => x.id === p.market_category_id);
    if (!c) return null;
    const template = effective(c);
    const active = (p.variants || []).filter((v) => v.is_active !== false);
    const display = (a, v) => (a.type === 'measurement' && v && typeof v === 'object' ? `${v.value} ${v.unit}` : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v));
    return {
      category: { id: c.id, name: c.name, slug: c.slug },
      breadcrumb: [...c.path.map(find), c].map((x) => ({ id: x.id, name: x.name, slug: x.slug })),
      specifications: template.filter((e) => e.role === 'spec' && e.visible && p.specs?.[e.attribute.slug] !== undefined).map((e) => ({ slug: e.attribute.slug, name: e.attribute.name, value: p.specs[e.attribute.slug], display: display(e.attribute, p.specs[e.attribute.slug]) })),
      options: template.filter((e) => e.role === 'variation' && active.some((v) => v.attributes?.[e.attribute.slug])).map((e) => {
        const used = new Set(active.map((v) => v.attributes?.[e.attribute.slug]).filter(Boolean));
        return { slug: e.attribute.slug, name: e.attribute.name, type: e.attribute.type, values: e.attribute.options.filter((o) => used.has(o.value)).concat([...used].filter((u) => !e.attribute.options.some((o) => o.value === u)).map((value) => ({ value, hex: '' }))) };
      }),
      customizations: template.filter((e) => e.role === 'customization' && (p.customizations || []).includes(e.attribute.slug)).map((e) => ({ slug: e.attribute.slug, name: e.attribute.name, type: e.attribute.type, required: e.required, max_length: e.attribute.max_length, options: e.attribute.options.map((o) => o.value) })),
    };
  };
  /** GET /marketplace/products: market_category and filter_<slug> narrow the list. */
  const browse = (list, q) => {
    if (!q.market_category && !Object.keys(q).some((k) => k.startsWith('filter_'))) return { list, extra: {} };
    let out = list;
    let extra = {};
    if (q.market_category) {
      const c = find(q.market_category);
      const ids = new Set([c.id, ...db().categories.filter((x) => x.path.includes(c.id)).map((x) => x.id)]);
      out = out.filter((p) => ids.has(p.market_category_id));
      extra = { category: { id: c.id, name: c.name, slug: c.slug }, filters: filtersOf(c) };
    }
    for (const [k, raw] of Object.entries(q)) {
      if (!k.startsWith('filter_') || /_(min|max)$/.test(k)) continue;
      const slug = k.slice(7);
      const values = String(raw).toLowerCase().split(',').filter(Boolean);
      out = out.filter((p) => values.includes(String(p.specs?.[slug] ?? '').toLowerCase()) || (p.variants || []).some((v) => values.includes(String(v.attributes?.[slug] ?? '').toLowerCase())));
    }
    if (extra.filters) {
      extra.filters = extra.filters.map((f) => ({ ...f, options: f.options.map((o) => ({ ...o, count: out.filter((p) => p.specs?.[f.slug] === o.value || (p.variants || []).some((v) => v.attributes?.[f.slug] === o.value)).length })) }));
    }
    return { list: out, extra };
  };

  const routes = [
    ['GET', '/marketplace/categories', () => tree(true)],
    ['GET', '/marketplace/categories/:key', (r, p) => {
      const c = find(p.key);
      const template = effective(c);
      return { category: view(c), breadcrumb: c.path.map(find).map((x) => ({ id: x.id, name: x.name, slug: x.slug })), children: db().categories.filter((x) => x.parent_id === c.id).map(view), specifications: template.filter((e) => e.visible && e.role !== 'customization').map((e) => ({ attribute: e.attribute, role: e.role })), filters: filtersOf(c) };
    }],
    ['GET', '/vendor/store/market-categories', () => tree(true)],
    ['GET', '/vendor/store/market-categories/:id/template', (r, p) => { const c = find(p.id); return { category: view(c), attributes: effective(c) }; }],
    ['GET', '/vendor/store/category-requests', () => ({ requests: db().requests.map(reqView) })],
    ['POST', '/vendor/store/category-requests', (r) => {
      const name = String(r.body?.name || '').trim();
      if (name.length < 2) fail(400, 'Name the category you need.', 'VALIDATION_ERROR', { name: '2-80 characters' });
      const req = { id: nextId('mreq'), name, parent_id: r.body.parent_id || null, reason: r.body.reason || '', status: 'pending', admin_note: '', category_id: null, shop: { id: 'demo', name: 'Demo shop' }, created_at: nowIso(), reviewed_at: null };
      db().requests.unshift(req);
      return { request: reqView(req) };
    }],
    ['GET', '/admin/marketplace/categories', () => tree(false)],
    ['POST', '/admin/marketplace/categories', (r) => {
      const b = r.body || {};
      if (String(b.name || '').trim().length < 2) fail(400, 'Give the category a name.', 'VALIDATION_ERROR', { name: '2-80 characters' });
      const parent = b.parent_id ? find(b.parent_id) : null;
      const c = { id: nextId('mcat'), name: b.name.trim(), slug: slugify(b.name), parent_id: parent?.id || null, path: parent ? [...parent.path, parent.id] : [], depth: parent ? parent.depth + 1 : 0, sort_order: db().categories.filter((x) => x.parent_id === (parent?.id || null)).length, status: 'active', description: b.description || '', image_url: b.image_url || '', icon: b.icon || '', seo: b.seo || { title: '', description: '' }, template_version: 1, attributes: [] };
      db().categories.push(c);
      return { category: view(c) };
    }],
    ['PATCH', '/admin/marketplace/categories/reorder', (r) => { (r.body?.ids || []).forEach((id, i) => { find(id).sort_order = i; }); return { reordered: (r.body?.ids || []).length }; }],
    ['PATCH', '/admin/marketplace/categories/:id', (r, p) => {
      const c = find(p.id);
      const b = r.body || {};
      ['name', 'description', 'icon', 'status', 'image_url', 'seo'].forEach((k) => { if (b[k] !== undefined) c[k] = b[k]; });
      if (b.parent_id !== undefined) {
        const parent = b.parent_id ? find(b.parent_id) : null;
        if (parent && (parent.id === c.id || parent.path.includes(c.id))) fail(400, 'A category cannot go inside itself.', 'VALIDATION_ERROR', { parent_id: 'a descendant or itself' });
        Object.assign(c, { parent_id: parent?.id || null, path: parent ? [...parent.path, parent.id] : [], depth: parent ? parent.depth + 1 : 0 });
      }
      return { category: view(c) };
    }],
    ['GET', '/admin/marketplace/categories/:id/template', (r, p) => { const c = find(p.id); return { category: view(c), attributes: effective(c, true) }; }],
    ['PUT', '/admin/marketplace/categories/:id/template', (r, p) => {
      const c = find(p.id);
      c.attributes = (r.body?.attributes || []).map((e, i) => ({ ...e, sort_order: i }));
      c.template_version += 1;
      return { category: view(c), attributes: effective(c, true) };
    }],
    ['GET', '/admin/marketplace/attributes', (r) => {
      const q = String(Object.fromEntries(r.query || []).q || '').toLowerCase();
      return { attributes: db().attributes.filter((a) => !q || a.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name)) };
    }],
    ['POST', '/admin/marketplace/attributes', (r) => {
      const b = r.body || {};
      if (String(b.name || '').trim().length < 2) fail(400, 'Give the attribute a name.', 'VALIDATION_ERROR', { name: '2-60 characters' });
      const a = { id: nextId('mattr'), slug: slugify(b.name), description: '', options: [], units: [], min: null, max: null, max_length: null, status: 'active', ...b, units: typeof b.units === 'string' ? b.units.split(',').map((u) => u.trim()).filter(Boolean) : b.units || [] };
      db().attributes.push(a);
      return { attribute: a };
    }],
    ['PATCH', '/admin/marketplace/attributes/:id', (r, p) => {
      const a = attr(p.id) || fail(404, 'Attribute not found.', 'ATTRIBUTE_NOT_FOUND');
      const { type, allow_removing_options: allow, ...b } = r.body || {};
      if (type && type !== a.type) fail(409, 'The type of an existing attribute cannot change. Make a new attribute instead.', 'ATTRIBUTE_TYPE_LOCKED');
      if (b.options && !allow) {
        const dropped = a.options.filter((o) => !b.options.some((x) => x.value === o.value)).map((o) => o.value);
        if (dropped.length) fail(409, `Removing ${dropped.join(', ')} may leave products with an unknown value. Send allow_removing_options: true to do it anyway.`, 'OPTION_IN_USE', { removed: dropped });
      }
      Object.assign(a, b, typeof b.units === 'string' ? { units: b.units.split(',').map((u) => u.trim()).filter(Boolean) } : {});
      return { attribute: a };
    }],
    ['GET', '/admin/marketplace/category-requests', (r) => {
      const status = Object.fromEntries(r.query || []).status;
      return { requests: db().requests.filter((x) => !status || x.status === status).map(reqView) };
    }],
    ['POST', '/admin/marketplace/category-requests/:id/review', (r, p) => {
      const req = db().requests.find((x) => x.id === p.id) || fail(404, 'Request not found.', 'REQUEST_NOT_FOUND');
      if (!['pending', 'clarify'].includes(req.status)) fail(409, 'This request was already answered.', 'REQUEST_CLOSED');
      const b = r.body || {};
      if (['reject', 'clarify'].includes(b.action) && !String(b.note || '').trim()) fail(400, 'Say why, so the shop knows.', 'VALIDATION_ERROR', { note: 'required' });
      if (b.action === 'approve') {
        const parent = b.parent_id ? find(b.parent_id) : null;
        const c = { id: nextId('mcat'), name: b.name || req.name, slug: slugify(b.name || req.name), parent_id: parent?.id || null, path: parent ? [...parent.path, parent.id] : [], depth: parent ? parent.depth + 1 : 0, sort_order: 99, status: 'active', description: req.reason, image_url: '', icon: '', seo: { title: '', description: '' }, template_version: 1, attributes: [] };
        db().categories.push(c);
        Object.assign(req, { status: 'approved', category_id: c.id });
      } else if (b.action === 'map') Object.assign(req, { status: 'mapped', category_id: find(b.category_id).id });
      else if (b.action === 'reject') req.status = 'rejected';
      else if (b.action === 'clarify') req.status = 'clarify';
      else fail(400, 'Choose approve, map, clarify or reject.', 'VALIDATION_ERROR');
      Object.assign(req, { admin_note: b.note || '', reviewed_at: nowIso() });
      return { request: reqView(req) };
    }],
  ];
  return { routes, apply, describe, browse };
}
