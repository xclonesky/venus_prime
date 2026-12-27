// Venus Prime SEO worker for Cloudflare Pages. Keep this file next to index.html.
const ORIGIN = 'https://venusprime.pages.dev';
const GOOGLE_VERIFY = 'LZ-tWpD9ye6h6qOG4Y9vhRXNCmVIK5ND2ZfdQPDqGO4'; // Google Search Console
const SB = 'https://ylvcxznoyzcmuiqyyxwm.supabase.co/rest/v1';
const KEY = 'sb_publishable_S3HaikYCNwAadqPG_RdIig_J-k4qL5J'; // public key, already in index.html

const SITE_DESC = 'Venus Prime is your home for unlimited stories: stream movies, series and originals, build playlists and watch anywhere, on any screen.';

// Same link format as the app's own router
const slug = t => String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'title';
const code = id => String(parseInt(String(id).replace(/-/g, '').slice(0, 8), 16) % 10000).padStart(4, '0');
const link = t => `${ORIGIN}/${slug(t.title)}-${code(t.id)}`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const image = t => [t.backdrop_url, t.poster_url].find(u => /^https?:/i.test(u || '')) || ORIGIN + '/og-image.png';

async function titles() {
  const r = await fetch(`${SB}/titles?select=id,title,kind,year,synopsis,poster_url,backdrop_url,age_rating&status=eq.published&order=created_at.desc&limit=1000`,
    { headers: { apikey: KEY }, cf: { cacheTtl: 600, cacheEverything: true } });
  if (!r.ok) throw new Error('Supabase ' + r.status);
  // 18+ titles are not offered to search engines
  return (await r.json()).filter(t => t.age_rating !== '18+');
}

function page(res, { name, desc, url, img, ld, body, noindex, status }) {
  const set = (attr, value) => ({ element: e => { e.setAttribute(attr, value); } });
  const out = new HTMLRewriter()
    .on('head > title', { element: e => { e.setInnerContent(name); } })
    .on('meta[name="description"]', { element: e => e.remove() })
    .on('meta[name="robots"]', { element: e => e.remove() })
    .on('link[rel="canonical"]', { element: e => e.remove() })
    .on('meta[property^="og:"]', { element: e => e.remove() })
    .on('meta[name^="twitter:"]', { element: e => e.remove() })
    .on('script[type="application/ld+json"]', { element: e => e.remove() })
    // the app loads these with relative paths, which would break on title links
    .on('link[href="manifest.webmanifest"]', set('href', '/manifest.webmanifest'))
    .on('link[href="icon-192.png"]', set('href', '/icon-192.png'))
    .on('head', { element: e => e.append(
      `<meta name="description" content="${esc(desc)}">` +
      `<meta name="robots" content="${noindex ? 'noindex' : 'index,follow,max-image-preview:large'}">` +
      (noindex ? '' : `<link rel="canonical" href="${esc(url)}">`) +
      `<meta property="og:type" content="website"><meta property="og:site_name" content="Venus Prime">` +
      `<meta property="og:title" content="${esc(name)}"><meta property="og:description" content="${esc(desc)}">` +
      `<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(img)}">` +
      `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(img)}">` +
      (GOOGLE_VERIFY ? `<meta name="google-site-verification" content="${esc(GOOGLE_VERIFY)}">` : '') +
      (ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''), { html: true }) })
    .on('body', { element: e => { if (body) e.append(body, { html: true }); } })
    .transform(res);
  const h = new Headers(out.headers);
  h.set('content-type', 'text/html; charset=utf-8');
  h.set('cache-control', 'public, max-age=0, must-revalidate');
  h.delete('etag'); h.delete('content-length');
  return new Response(out.body, { status: status || 200, headers: h });
}

// Visible "about" footer: gives Google (and visitors) real text and links to every title
function footer(list, t) {
  const about = t ? `<img src="${esc(image(t))}" alt="${esc(t.title)} poster" loading="lazy" style="max-width:240px;border-radius:12px">` +
    `<h2>Watch ${esc(t.title)}${t.year ? ` (${esc(t.year)})` : ''} on Venus Prime</h2><p>${esc(t.synopsis || '')}</p>` : '<h2>Watch on Venus Prime</h2>';
  return `<style>body:has(#app.hide) #vpseo{display:none}</style><footer id="vpseo" style="padding:32px 20px 96px;max-width:1000px;margin:auto;font-size:13px;opacity:.75">${about}` +
    `<nav>${list.map(x => `<a href="${esc(link(x))}" style="color:inherit;display:inline-block;margin:0 14px 8px 0">${esc(x.title)}</a>`).join('')}</nav></footer>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (path === '/robots.txt')
      return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain' } });

    if (path === '/sitemap.xml') {
      try {
        const list = await titles();
        const pics = t => [...new Set([t.poster_url, t.backdrop_url])].filter(u => /^https?:/i.test(u || '')).map(u => `<image:image><image:loc>${esc(u)}</image:loc></image:image>`).join('');
        const urls = `<url><loc>${ORIGIN}/</loc></url>` + list.map(t => `<url><loc>${esc(link(t))}</loc>${pics(t)}</url>`).join('');
        return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${urls}</urlset>`,
          { headers: { 'content-type': 'application/xml; charset=utf-8' } });
      } catch (e) { return new Response('Temporarily unavailable', { status: 503 }); }
    }

    const m = path.match(/^\/([a-z0-9_]+)-(\d{4})$/);
    const home = path === '/' || path === '/index.html';
    if (!m && !home) return env.ASSETS.fetch(request);

    // Ask for a fresh, full copy of the app (no 304s, which cannot be rewritten)
    const app = await env.ASSETS.fetch(new Request(new URL('/', url), { headers: { accept: 'text/html' } }));
    let list;
    try { list = await titles(); } catch (e) { return app; } // never break the site over SEO

    if (home) return page(app, {
      name: 'Venus Prime | Unlimited Stories', desc: SITE_DESC, url: ORIGIN + '/', img: ORIGIN + '/og-image.png',
      ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Venus Prime', alternateName: ['VenusPrime', 'Venus Prime Unlimited Stories'], url: ORIGIN + '/' },
      body: footer(list)
    });

    const t = list.find(x => code(x.id) === m[2] && slug(x.title) === m[1]);
    if (!t) return page(app, { name: 'Venus Prime', desc: SITE_DESC, url: url.href, img: ORIGIN + '/og-image.png', noindex: true, status: 404 });

    const name = `Watch ${t.title}${t.year ? ` (${t.year})` : ''} | Venus Prime`;
    const desc = clip(t.synopsis || `Watch ${t.title} on Venus Prime.`, 155);
    return page(app, {
      name, desc, url: link(t), img: image(t), body: footer(list, t),
      ld: { '@context': 'https://schema.org', '@type': t.kind === 'movie' ? 'Movie' : 'CreativeWorkSeries', name: t.title, description: desc, image: image(t), url: link(t) }
    });
  }
};
