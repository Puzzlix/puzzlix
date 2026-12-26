// One name for each place players come from, whatever form it arrived in: a link's utm tag, a site's address, an app's id, or one
// of our own shared links. Used by the score server for the return numbers on /stats/ (METRICS.md "Sources"). Pure.
const RULES = [
  ['Reddit', /reddit|^redd\.it$/],
  ['Hacker News', /ycombinator|hackernews|hacker[ _-]news|^hn$|hn\.algolia/],
  ['Instagram', /instagram|^ig$/],
  ['Facebook', /facebook|^fb$|^fb\.(me|com)$|messenger/],
  ['YouTube', /youtube|^youtu\.be$|^yt$/],
  ['WhatsApp', /whatsapp|^wa\.me$/],
  ['X', /twitter|^t\.co$|^x\.com$|^x$/],
  ['LinkedIn', /linkedin|^lnkd\.in$/],
  ['TikTok', /tiktok/],
  ['Telegram', /telegram|^t\.me$/],
  ['Discord', /discord/],
  ['Product Hunt', /producthunt|product[ _-]hunt/],
  ['Email', /^(e-?mail|newsletter)$|^mail\.|\.mail\.|^com\.google\.android\.gm$|^outlook\./],
  ['Search', /(^|\.)google\.[a-z.]{2,7}$|^google$|googlequicksearchbox|(^|\.)bing\.com$|^bing$|duckduckgo|(^|\.)yahoo\.|ecosia|search\.brave|(^|\.)yandex\.|baidu|startpage|qwant|kagi/],
];
const OURS = { 'league invite': 'League invite', 'challenge link': 'Challenge link', 'puzzle link': 'Custom puzzle link', 'our email': 'Our emails', direct: 'Direct' };

/** 'tag:ig/story/launch' -> 'Instagram', 'old.reddit.com' -> 'Reddit', 'some-directory.com' -> 'some-directory.com'. */
export function sourceName(src) {
  const s = String(src || '').toLowerCase().trim();
  if (OURS[s]) return OURS[s];
  // a tag names its source first: tag:<source>/<medium>/<campaign>
  const from = (s.startsWith('tag:') ? s.slice(4).split('/')[0] : s).replace(/^(www|m)\./, '');
  if (!from || from === 'own') return 'Other';
  return RULES.find(([, re]) => re.test(from))?.[0] || from.slice(0, 40);
}
