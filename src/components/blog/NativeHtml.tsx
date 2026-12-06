import React from 'react';
import { View, Text, Linking } from 'react-native';
import { ThemeColors } from '../../theme';

// Android/iOS: shows a blog post's HTML (from the 0waste.co.in admin) as native text,
// so posts written or edited there read in full inside the app with no app update.
// Covers what the editor produces: p, h2, h3, ul/ol/li, table, blockquote,
// strong/b, em/i, a, br. Anything else is shown as plain text.

type Inline = { text: string; bold?: boolean; italic?: boolean; href?: string };

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
const decode = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

function parseInline(html: string): Inline[] {
  const out: Inline[] = [];
  let bold = 0, italic = 0;
  const hrefs: string[] = [];
  const re = /<\/?([a-z0-9]+)([^>]*)>|([^<]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[3] !== undefined) {
      const text = decode(m[3].replace(/\s+/g, ' '));
      if (text) out.push({ text, bold: bold > 0, italic: italic > 0, href: hrefs[hrefs.length - 1] });
      continue;
    }
    const tag = m[1].toLowerCase();
    const closing = m[0][1] === '/';
    if (tag === 'strong' || tag === 'b' || tag === 'th') bold += closing ? -1 : 1;
    else if (tag === 'em' || tag === 'i') italic += closing ? -1 : 1;
    else if (tag === 'a') {
      if (closing) hrefs.pop();
      else hrefs.push(decode(/href\s*=\s*"([^"]*)"/i.exec(m[2])?.[1] ?? ''));
    } else if (tag === 'br') out.push({ text: '\n' });
  }
  // Trim the edges of the block.
  if (out.length) {
    out[0] = { ...out[0], text: out[0].text.replace(/^\s+/, '') };
    const last = out.length - 1;
    out[last] = { ...out[last], text: out[last].text.replace(/\s+$/, '') };
  }
  return out.filter((s) => s.text);
}

type Block =
  | { kind: 'p' | 'h2' | 'h3' | 'quote'; inl: Inline[] }
  | { kind: 'list'; ordered: boolean; items: Inline[][] }
  | { kind: 'table'; rows: Inline[][][] };

function parseBlocks(html: string): Block[] {
  const blocks: Block[] = [];
  const re = /<(p|h[1-6]|ul|ol|table|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  let last = 0;
  const loose = (s: string) => { const inl = parseInline(s); if (inl.length) blocks.push({ kind: 'p', inl }); };
  while ((m = re.exec(html))) {
    loose(html.slice(last, m.index));
    last = re.lastIndex;
    const tag = m[1].toLowerCase();
    const inner = m[2];
    if (tag === 'ul' || tag === 'ol') {
      const items = [...inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((x) => parseInline(x[1]));
      blocks.push({ kind: 'list', ordered: tag === 'ol', items });
    } else if (tag === 'table') {
      const rows = [...inner.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
        [...r[1].matchAll(/<(t[hd])\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((c) => parseInline(c[1] === 'th' || c[1] === 'TH' ? `<strong>${c[2]}</strong>` : c[2])),
      );
      blocks.push({ kind: 'table', rows });
    } else if (tag === 'blockquote') {
      blocks.push({ kind: 'quote', inl: parseInline(inner.replace(/<\/?p\b[^>]*>/gi, ' ')) });
    } else {
      const kind = tag === 'p' ? 'p' : tag === 'h1' || tag === 'h2' ? 'h2' : 'h3';
      const inl = parseInline(inner);
      if (inl.length) blocks.push({ kind, inl });
    }
  }
  loose(html.slice(last));
  return blocks;
}

export function NativeHtml({ html, colors, onOpenPost }: { html: string; colors: ThemeColors; onOpenPost: (slug: string) => void }) {
  const blocks = React.useMemo(() => parseBlocks(html), [html]);

  const press = (href: string) => {
    const post = /^(?:https?:\/\/(?:www\.)?(?:0waste\.co\.in|karmaverse\.earth))?\/blog\/([^/?#]+)/i.exec(href);
    if (post) return onOpenPost(decodeURIComponent(post[1]));
    if (/^https?:|^mailto:|^tel:/i.test(href)) Linking.openURL(href).catch(() => {});
  };

  const spans = (inl: Inline[], base: object) => (
    <Text style={base}>
      {inl.map((s, i) => (
        <Text
          key={i}
          onPress={s.href ? () => press(s.href!) : undefined}
          style={[
            s.bold && { fontWeight: '700', color: colors.text },
            s.italic && { fontStyle: 'italic' },
            s.href && { color: colors.primary, fontWeight: '700', textDecorationLine: 'underline' },
          ]}
        >
          {s.text}
        </Text>
      ))}
    </Text>
  );

  const body = { fontSize: 16.5, lineHeight: 27, color: colors.textMuted };

  return (
    <View style={{ gap: 16 }}>
      {blocks.map((b, i) => {
        if (b.kind === 'h2') return <View key={i} style={{ marginTop: 14 }}>{spans(b.inl, { fontSize: 22, lineHeight: 28, fontWeight: '800', color: colors.text })}</View>;
        if (b.kind === 'h3') return <View key={i} style={{ marginTop: 8 }}>{spans(b.inl, { fontSize: 18, lineHeight: 24, fontWeight: '800', color: colors.text })}</View>;
        if (b.kind === 'quote') {
          return (
            <View key={i} style={{ borderLeftWidth: 3, borderLeftColor: colors.primary, paddingLeft: 12 }}>
              {spans(b.inl, { ...body, fontStyle: 'italic', color: colors.text })}
            </View>
          );
        }
        if (b.kind === 'list') {
          return (
            <View key={i} style={{ gap: 8 }}>
              {b.items.map((it, j) => (
                <View key={j} style={{ flexDirection: 'row' }}>
                  <Text style={[body, { width: 24, color: colors.primary, fontWeight: '700' }]}>{b.ordered ? `${j + 1}.` : '•'}</Text>
                  <View style={{ flex: 1 }}>{spans(it, body)}</View>
                </View>
              ))}
            </View>
          );
        }
        if (b.kind === 'table') {
          return (
            <View key={i} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden' }}>
              {b.rows.map((row, j) => (
                <View key={j} style={{ flexDirection: 'row', borderTopWidth: j ? 1 : 0, borderTopColor: colors.border }}>
                  {row.map((cell, k) => (
                    <View key={k} style={{ flex: 1, padding: 8 }}>{spans(cell, { fontSize: 14, lineHeight: 20, color: colors.textMuted })}</View>
                  ))}
                </View>
              ))}
            </View>
          );
        }
        return <View key={i}>{spans(b.inl, body)}</View>;
      })}
    </View>
  );
}
