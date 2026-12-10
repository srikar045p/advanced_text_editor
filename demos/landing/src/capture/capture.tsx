// Screenshot harness for the docs page. Not part of the built site: capture.html is not a
// build input (see vite.config.ts). scripts/capture-screenshots.mjs opens it with ?shot=<name>
// and drives the editor into each state with Playwright.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';
import '@srikarp/advanced_text_editor/styles';
import '../site.css';
import photo from './sample-photo.jpg?inline';

const shot = new URLSearchParams(location.search).get('shot') ?? 'overview';
if (shot === 'dark') document.documentElement.classList.add('dark');

const OVERVIEW = `<h2>Release notes: version 2.4</h2>
<p>We rebuilt the <strong>billing page</strong> and made exports <em>three times faster</em>. <span style="color: #4f46e5;">Teams on the Pro plan</span> get the new reports <span style="background-color: #fef08a;">today</span>.</p>
<ul><li>New invoice templates</li><li>CSV and PDF exports</li><li>Audit log for admins</li></ul>
<blockquote>Questions? Reply to this email or visit the <a href="https://example.com">help centre</a>.</blockquote>`;

const TABLE = `<h3>Plans</h3>
<table style="border-collapse: collapse; width: 100%;"><thead><tr>
<th scope="col" style="border: 1px solid #cbd5e1; padding: 6px 10px; background-color: #eef2ff;">Plan</th>
<th scope="col" style="border: 1px solid #cbd5e1; padding: 6px 10px; background-color: #eef2ff;">Price</th>
<th scope="col" style="border: 1px solid #cbd5e1; padding: 6px 10px; background-color: #eef2ff;">Seats</th></tr></thead><tbody>
<tr><td style="border: 1px solid #cbd5e1; padding: 6px 10px;">Starter</td><td style="border: 1px solid #cbd5e1; padding: 6px 10px;">Free</td><td style="border: 1px solid #cbd5e1; padding: 6px 10px;">1</td></tr>
<tr><td style="border: 1px solid #cbd5e1; padding: 6px 10px;">Team</td><td style="border: 1px solid #cbd5e1; padding: 6px 10px;">$12 / month</td><td style="border: 1px solid #cbd5e1; padding: 6px 10px;">10</td></tr>
<tr><td style="border: 1px solid #cbd5e1; padding: 6px 10px;">Business</td><td style="border: 1px solid #cbd5e1; padding: 6px 10px;">$29 / month</td><td style="border: 1px solid #cbd5e1; padding: 6px 10px;">Unlimited</td></tr>
</tbody></table><p>Prices exclude tax.</p>`;

const IMAGE = `<h3>Trip report</h3><p>The view from the ridge at sunrise.</p>
<p><img src="${photo}" alt="Mountain ridges at sunrise" style="width: 70%;"></p><p>We reached the top just before six.</p>`;

const DARK = `<h2>Release notes: version 2.4</h2>
<p>We rebuilt the <strong>billing page</strong> and made exports <em>three times faster</em>. Read the <a href="https://example.com">upgrade guide</a>.</p>
<ol><li>New invoice templates</li><li>CSV and PDF exports</li><li>Audit log for admins</li></ol>
<pre>npm install @srikarp/advanced_text_editor</pre>`;

const LIMIT = `<p>The course was well paced and the exercises matched the lectures. I would have liked more time on testing, but the final project tied everything together nicely.</p>`;

const PREVIEW = `<h3>About me</h3><p>Product designer in <strong>Hyderabad</strong>. I write about design systems and accessible interfaces. Find my talks <a href="https://example.com">here</a>.</p>`;

function Harness() {
  const [html, setHtml] = useState(
    shot === 'table' ? TABLE : shot === 'image' ? IMAGE : shot === 'limit' ? LIMIT : shot === 'preview' ? PREVIEW : shot === 'paste' ? '<p>Notes from the meeting:</p><p></p>' : shot === 'dark' ? DARK : OVERVIEW,
  );
  return (
    <div id="shot" style={{ width: 640, padding: 16 }}>
      <AdvancedEditor
        initialValue={html}
        onChange={setHtml}
        minHeight={shot === 'preview' ? 80 : shot === 'limit' ? 110 : 180}
        maxWords={shot === 'limit' ? 30 : undefined}
        previewOnClose={shot === 'preview'}
        open={shot === 'preview' ? false : undefined}
        fullscreenButton
        ariaLabel="Screenshot editor"
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Harness />
  </StrictMode>,
);
