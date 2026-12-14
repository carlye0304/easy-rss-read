export const SIDEBAR_HTML = `
<nav class="nav aside aside_feed" id="aside_feed">
<form name="mark_read_aside" class="mark-read-aside" method="post">
<input type="hidden" name="_csrf" value="csrf-123" />
<ul id="sidebar" class="tree scrollbar-thin">
  <li class="tree-folder category all"><a class="tree-folder-title" data-unread="3"><span class="title" data-unread="3">Main stream</span></a></li>
  <li id="c_2" class="tree-folder category" data-unread="3">
    <a href="./?get=c_2" class="tree-folder-title"><button class="dropdown-toggle">v</button><span title="Open" class="title" data-unread="3">AI &amp; Research</span></a>
    <ul class="tree-folder-items">
<li id="f_7" class="item feed" data-unread="2" data-priority="10"><div class="dropdown no-mobile">
  <div id="dropdown-7" class="dropdown-target"></div><a href="#dropdown-7" class="dropdown-toggle" title="Menu" data-fweb="https://openai.com/news/">*</a>
</div><a class="item-title" title="Open" data-unread="2" href="./?get=f_7">
<img class="favicon" src="../f.php?h=abc" alt="✇" loading="lazy" /><span class="title">OpenAI News</span></a></li>
<li id="f_9" class="item feed" data-unread="1" data-priority="10"><a class="item-title" data-unread="1" href="./?get=f_9"><span class="title">Anthropic</span></a></li>
    </ul>
  </li>
  <li class="tree-bottom"></li>
</ul>
</form>
</nav>`

export function rssXml(items: readonly { id: string; title: string; body: string }[]): string {
  const entries = items.map((item) => `
    <item>
      <title>${item.title}</title>
      <link>https://example.com/${item.id}</link>
      <dc:creator>Ada Lovelace</dc:creator>
      <description><![CDATA[${item.body}]]></description>
      <pubDate>Mon, 14 Dec 2026 10:00:00 +0000</pubDate>
      <guid isPermaLink="false">${item.id}</guid>
    </item>`).join('')
  return `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>FreshRSS</title>${entries}</channel></rss>`
}

export const ITEM_A = {
  id: '1700000000000001',
  title: 'Scaling laws &amp; alignment',
  body: '<div><p>Large models learn <b>fast</b>. They generalize well.</p></div>',
}

export const ITEM_B = {
  id: '1700000000000002',
  title: 'Second post',
  body: '<p>Second article body text.</p>',
}

export const ITEM_C = {
  id: '1700000000000003',
  title: 'Constitutional AI',
  body: '<p>Claude reads the constitution.</p>',
}

export function routeFetch(routes: Readonly<Record<string, string>>): typeof fetch {
  return async (input) => {
    const href = input instanceof Request ? input.url : String(input)
    const key = Object.keys(routes).find((part) => href.includes(part))
    if (key === undefined) {
      return new Response('missing', { status: 404 })
    }
    return new Response(routes[key], { status: 200 })
  }
}
