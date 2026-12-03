import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/server/auth/admin';
import { getPostById, getPostDraft } from '@/server/blog/admin-queries';
import { listMedia } from '@/server/media/admin';
import { revisionOf } from '@/server/blog/revision';
import PostEditor, { type EditablePost } from '../../_components/post-editor';

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const post = await getPostById(admin, id);
  if (!post) notFound();

  const draft = await getPostDraft(admin, post.id);
  const content = draft ?? post;

  const initial: EditablePost = {
    id: post.id,
    title: content.title,
    slug: content.slug,
    excerpt: content.excerpt ?? '',
    body_md: content.body_md,
    tags: content.tags.join(', '),
    seo_title: content.seo_title ?? '',
    seo_description: content.seo_description ?? '',
    cover_media_id: content.cover_media_id,
    revision: revisionOf(content),
    has_draft: !!draft,
    live_slug: post.slug,
    status: post.status,
    published_at: post.published_at,
    updated_at: post.updated_at,
    ursa_indexed_at: post.ursa_indexed_at,
    ursa_error: post.ursa_error,
  };
  return <PostEditor initial={initial} media={await listMedia(admin)} />;
}
