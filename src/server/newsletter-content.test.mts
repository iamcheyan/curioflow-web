import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeNewsletterContent } from "./newsletter-content.ts";

test("sanitizes newsletter HTML and strips remote images", () => {
  const content = sanitizeNewsletterContent({
    html: `<article><h1>Weekly</h1><script>alert(1)</script><p onclick="bad()">Read <a href="https://example.com/post">this</a>.</p><img src="https://tracker.example/pixel.gif" width="1" height="1"></article>`
  });

  assert.equal(content.text, "Weekly\n\nRead this.");
  assert.doesNotMatch(content.html ?? "", /script|onclick|tracker\.example/i);
  assert.match(content.html ?? "", /https:\/\/example\.com\/post/);
});

test("extracts the authored Substack post from the email template", () => {
  const content = sanitizeNewsletterContent({
    html: `<!doctype html><html><head><title>Mail title</title></head><body>
      <div class="preview">Preview &#847; &shy; &nbsp;</div>
      <table class="email-body-container"><tr><td>
        <h1>Mail title</h1><p>Subscribe here for more</p>
        <div class="post typography"><div class="body markup">
          <p>正文含有<a href="https://example.com/post">链接</a>。</p>
          <table><tr><td>正文里的表格</td></tr></table>
          <p>作者附注</p>
        </div></div>
        <p>Invite friends · Like · Comment · Restack · Unsubscribe</p>
      </td></tr></table></body></html>`
  });

  assert.equal(content.text, "正文含有链接。\n\n正文里的表格\n\n作者附注");
  assert.doesNotMatch(content.html ?? "", /Mail title|Preview|Subscribe|Invite|Unsubscribe|email-body-container/);
  assert.match(content.html ?? "", /<table>[\s\S]*正文里的表格[\s\S]*<\/table>/);
  assert.match(content.html ?? "", /href="https:\/\/example\.com\/post"/);
});

test("drops explicitly hidden content and keeps the body of other senders", () => {
  const content = sanitizeNewsletterContent({ html: `
    <div hidden>Hidden attribute</div>
    <div style="display: none !important">CSS preview</div>
    <span style="mso-hide: all">Outlook preview</span>
    <div class="post typography"><div class="body markup"><p>First</p></div></div>
    <p>Second</p>` });

  assert.equal(content.text, "First\n\nSecond");
  assert.doesNotMatch(content.html ?? "", /hidden|preview/i);
});

test("uses the plain text part when HTML is absent", () => {
  assert.deepEqual(sanitizeNewsletterContent({ text: "Hello\r\nworld" }), {
    html: null,
    text: "Hello\nworld"
  });
});
