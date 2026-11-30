/** Yahoo デベロッパーネットワーク規定の HTML（改変禁止） */
const YAHOO_ATTRIBUTION_HTML = `<!-- Begin Yahoo! JAPAN Web Services Attribution Snippet -->
<span style="margin:15px 15px 15px 15px"><a href="https://developer.yahoo.co.jp/sitemap/">Webサービス by Yahoo! JAPAN</a></span>
<!-- End Yahoo! JAPAN Web Services Attribution Snippet -->`;

export function YahooWebServiceCredit() {
  return <div dangerouslySetInnerHTML={{ __html: YAHOO_ATTRIBUTION_HTML }} />;
}
