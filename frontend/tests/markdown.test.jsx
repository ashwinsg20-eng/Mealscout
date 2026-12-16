import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from '../src/components/assistant/Markdown.jsx';

const html = (text) => renderToStaticMarkup(createElement(Markdown, { text }));

describe('assistant Markdown renderer', () => {
  it('renders lists, bold and tables', () => {
    const out = html('**Top picks**\n- Veg biryani ₹180\n- Paneer roll ₹150\n\n| App | Price |\n|---|---|\n| Swiggy | ₹200 |');
    expect(out).toContain('<strong class="font-bold">Top picks</strong>');
    expect(out).toContain('<ul');
    expect(out.match(/<li>/g)).toHaveLength(2);
    expect(out).toContain('<table');
    expect(out).toContain('Swiggy');
  });

  it('never renders raw HTML from the model', () => {
    const out = html('<script>alert(1)</script> <img src=x onerror=alert(1)>');
    expect(out).not.toContain('<script>');
    expect(out).not.toContain('<img');
    expect(out).toContain('&lt;script&gt;');
  });

  it('links only http(s) URLs', () => {
    const out = html('[ok](https://www.swiggy.com/x) and [bad](javascript:alert(1))');
    expect(out).toContain('href="https://www.swiggy.com/x"');
    expect(out).toContain('rel="noopener noreferrer nofollow"');
    expect(out).not.toContain('javascript:');
  });
});
