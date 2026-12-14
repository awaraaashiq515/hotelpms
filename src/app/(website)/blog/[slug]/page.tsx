import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Calendar } from 'lucide-react';
import { prisma } from '@/lib/prisma';

// Blog post page. Before this existed, every "Read More" link on /blog went to a 404.

export const dynamic = 'force-dynamic';

const BG = '#080d18';
const ROSE = '#e8a0a0';

async function getPost(slug: string) {
  try {
    return await prisma.websiteBlog.findFirst({ where: { slug, isActive: true } });
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) return { title: { absolute: 'Article not found | OrderMint PMS Blog' } };
  return {
    title: { absolute: post.metaTitle || `${post.title} | OrderMint PMS Blog` },
    description: post.metaDescription || post.excerpt || undefined,
    keywords: post.keywords || undefined,
    openGraph: {
      title: post.metaTitle || post.title,
      description: post.metaDescription || post.excerpt || undefined,
      images: post.imageUrl ? [post.imageUrl] : undefined,
      type: 'article',
    },
  };
}

/** Content is written only by the platform admin, but strip anything executable anyway. */
function cleanHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<(iframe|object|embed|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

function PostBody({ content }: { content: string }) {
  const looksLikeHtml = /<\/?(p|h[1-6]|ul|ol|li|div|br|strong|em|a|img|blockquote)\b/i.test(content);
  if (looksLikeHtml) {
    return (
      <div
        className="text-[15px] leading-8 text-white/75 [&_h1]:text-3xl [&_h2]:text-2xl [&_h3]:text-xl [&_h1]:font-bold [&_h2]:font-bold [&_h3]:font-bold [&_h1]:text-white [&_h2]:text-white [&_h3]:text-white [&_h2]:mt-10 [&_h3]:mt-8 [&_h2]:mb-4 [&_h3]:mb-3 [&_p]:mb-5 [&_a]:text-sky-400 [&_a]:underline [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_ul]:mb-5 [&_ol]:mb-5 [&_li]:mb-2 [&_strong]:text-white [&_blockquote]:border-l-4 [&_blockquote]:border-slate-700 [&_blockquote]:pl-4 [&_blockquote]:italic [&_img]:rounded-xl [&_img]:my-6"
        dangerouslySetInnerHTML={{ __html: cleanHtml(content) }}
      />
    );
  }
  // Plain text / simple markdown: headings and paragraphs
  const blocks = content.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
  return (
    <div className="space-y-5 text-[15px] leading-8" style={{ color: 'rgba(255,255,255,0.75)' }}>
      {blocks.map((b, i) => {
        const h = b.match(/^(#{1,3})\s+(.*)$/);
        if (h) {
          const size = h[1].length === 1 ? 'text-2xl' : h[1].length === 2 ? 'text-xl' : 'text-lg';
          return <h2 key={i} className={`${size} font-bold text-white pt-4`}>{h[2]}</h2>;
        }
        return <p key={i} className="whitespace-pre-line">{b.replace(/\*\*(.+?)\*\*/g, '$1')}</p>;
      })}
    </div>
  );
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();

  return (
    <main style={{ background: BG, color: '#fff', minHeight: '100vh' }}>
      <article className="container mx-auto px-6 max-w-3xl pt-32 pb-24">
        <Link href="/blog" className="inline-flex items-center gap-2 text-xs font-bold mb-8" style={{ color: ROSE }}>
          <ArrowLeft className="w-3.5 h-3.5" /> All articles
        </Link>

        <div className="flex items-center gap-3 mb-4 text-[11px] text-slate-500">
          {post.category && (
            <span className="font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-slate-700/40 text-slate-300">
              {post.category}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            {new Date(post.publishedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
          </span>
          {post.author && <span>· {post.author}</span>}
        </div>

        <h1 className="text-3xl md:text-5xl font-black tracking-tight leading-tight mb-6">{post.title}</h1>
        {post.excerpt && (
          <p className="text-lg mb-10" style={{ color: 'rgba(255,255,255,0.5)' }}>{post.excerpt}</p>
        )}

        {post.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.imageUrl} alt={post.title} className="w-full rounded-2xl mb-10 border border-slate-800" />
        )}

        <PostBody content={post.content} />
      </article>
    </main>
  );
}
