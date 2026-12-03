import { createHash } from 'node:crypto';

/** The editable content of a post, as the editor saves it. */
export interface PostContent {
    slug: string;
    title: string;
    excerpt: string | null;
    body_md: string;
    tags: string[];
    seo_title: string | null;
    seo_description: string | null;
    cover_media_id: string | null;
}

export const pickContent = (p: PostContent): PostContent => ({
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt ?? null,
    body_md: p.body_md,
    tags: p.tags,
    seo_title: p.seo_title ?? null,
    seo_description: p.seo_description ?? null,
    cover_media_id: p.cover_media_id ?? null,
});

/**
 * Fingerprint of the content an editor tab started from. Used instead of `updated_at`, which also
 * moves when Ursa records an indexing result.
 */
export const revisionOf = (post: PostContent): string => createHash('sha256').update(JSON.stringify(pickContent(post))).digest('hex');
