import type { AdminUser } from '../auth/admin';
import { supabaseAdmin } from '../services/supabase';
import { extractMediaIds, readingMinutes } from './markdown';
import type { PostInput } from './post-input';
import { pickContent, revisionOf, type PostContent } from './revision';
import { ADMIN_POST_COLUMNS, POST_COLUMNS, type AdminPost, type Post } from './types';

/**
 * Writes go through the service-role client, which bypasses row level security, so every function
 * here takes the `AdminUser` that `requireAdmin()` returns. The parameter is unused at runtime; it
 * makes it a type error to call these from code that has not passed the auth check.
 */

export type PostSummary = Pick<AdminPost, 'id' | 'slug' | 'title' | 'status' | 'published_at' | 'updated_at' | 'tags' | 'ursa_indexed_at' | 'ursa_error'>;

export class AdminError extends Error {
    constructor(message: string, readonly field?: string) {
        super(message);
    }
}

export async function listAllPosts(_admin: AdminUser, status?: 'draft' | 'published'): Promise<PostSummary[]> {
    let query = supabaseAdmin
        .from('posts')
        .select('id, slug, title, status, published_at, updated_at, tags, ursa_indexed_at, ursa_error')
        .order('updated_at', { ascending: false })
        .limit(200);
    if (status) query = query.eq('status', status);
    const { data, error } = await query;
    if (error) throw new Error(`posts query failed: ${error.message}`);
    return data as PostSummary[];
}

export async function getPostById(_admin: AdminUser, id: string): Promise<AdminPost | null> {
    const { data, error } = await supabaseAdmin.from('posts').select(ADMIN_POST_COLUMNS).eq('id', id).maybeSingle();
    if (error) throw new Error(`post query failed: ${error.message}`);
    return data as AdminPost | null;
}

const CONFLICT = 'This post was changed somewhere else (another tab or device). Copy anything you need, then reload.';

/** Fails before anything is written if the content refers to images that are gone. */
async function assertMediaExists(ids: Set<string>) {
    if (!ids.size) return;
    const { data, error } = await supabaseAdmin.from('media').select('id').in('id', [...ids]);
    if (error) throw new Error(`media lookup failed: ${error.message}`);
    const missing = ids.size - (data as { id: string }[]).length;
    if (missing > 0) throw new AdminError(`This post uses images that no longer exist (${missing}). Remove them or re-upload.`, 'body_md');
}

function mediaIdsOf(...contents: PostContent[]): Set<string> {
    const ids = new Set<string>();
    for (const content of contents) {
        for (const id of extractMediaIds(content.body_md)) ids.add(id);
        if (content.cover_media_id) ids.add(content.cover_media_id);
    }
    return ids;
}

/**
 * Make `post_media` match the images in use (it blocks deleting an image still in use). New links are
 * added before old ones are removed, so a failure part-way never leaves an image unprotected.
 */
async function syncPostMedia(postId: string, ids: Set<string>) {
    if (ids.size) {
        const rows = [...ids].map((media_id) => ({ post_id: postId, media_id }));
        const { error } = await supabaseAdmin.from('post_media').upsert(rows, { onConflict: 'post_id,media_id', ignoreDuplicates: true });
        if (error) throw new Error(`post_media insert failed: ${error.message}`);
    }
    let stale = supabaseAdmin.from('post_media').delete().eq('post_id', postId);
    if (ids.size) stale = stale.not('media_id', 'in', `(${[...ids].join(',')})`);
    const { error } = await stale;
    if (error) throw new Error(`post_media cleanup failed: ${error.message}`);
}

/** True when migration 013 has not been run yet. */
const missingTable = (error: { code?: string }) => error.code === '42P01' || error.code === 'PGRST205';

/** Unpublished edits to a post, if any. */
export async function getPostDraft(_admin: AdminUser, postId: string): Promise<PostContent | null> {
    const { data, error } = await supabaseAdmin.from('post_drafts').select('fields').eq('post_id', postId).maybeSingle();
    if (error) {
        if (missingTable(error)) return null;
        throw new Error(`draft query failed: ${error.message}`);
    }
    return (data?.fields as PostContent | undefined) ?? null;
}

async function deleteDraft(postId: string) {
    const { error } = await supabaseAdmin.from('post_drafts').delete().eq('post_id', postId);
    if (error && !missingTable(error)) throw new Error(`draft delete failed: ${error.message}`);
}

/** Throw away unpublished edits, going back to what is live. */
export async function discardDraft(admin: AdminUser, postId: string): Promise<void> {
    const existing = await getPostById(admin, postId);
    if (!existing) throw new AdminError('This post no longer exists.');
    await deleteDraft(postId);
    await syncPostMedia(postId, mediaIdsOf(pickContent(existing)));
}

/** Remember a renamed post's old address. A failure is logged and does not undo the save. */
async function recordRedirect(postId: string, oldSlug: string, newSlug: string) {
    const removed = await supabaseAdmin.from('post_slug_redirects').delete().eq('old_slug', newSlug);
    const added = await supabaseAdmin.from('post_slug_redirects').upsert({ old_slug: oldSlug, post_id: postId }, { onConflict: 'old_slug' });
    const error = removed.error ?? added.error;
    if (error) console.error('[admin] could not record the slug redirect:', error.message);
}

export interface SaveResult {
    post: Post;
    previous: Pick<Post, 'slug' | 'tags'> | null;
    /** Fingerprint of what is now stored, for the next save */
    revision: string;
    /** True when the edits were kept aside and the live post was not touched */
    draft: boolean;
}

/**
 * Create or update a post's content. Never changes publishing state. A published post is only changed
 * when `live` is set; otherwise the edits are stored as its draft. `baseRevision` is what the editor
 * loaded: if the stored content has moved on since, nothing is written.
 */
export async function savePost(admin: AdminUser, input: PostInput, options: { live?: boolean; baseRevision?: string | null } = {}): Promise<SaveResult> {
    const content = pickContent(input);
    const fields = { ...content, reading_minutes: readingMinutes(input.body_md) };
    await assertMediaExists(mediaIdsOf(content));

    if (!input.id) {
        const { data, error } = await supabaseAdmin.from('posts').insert({ ...fields, status: 'draft' }).select(POST_COLUMNS).single();
        if (error) throw mapWriteError(error);
        const post = data as Post;
        await syncPostMedia(post.id, mediaIdsOf(content));
        return { post, previous: null, revision: revisionOf(content), draft: false };
    }

    const existing = await getPostById(admin, input.id);
    if (!existing) throw new AdminError('This post no longer exists.');
    const draft = await getPostDraft(admin, existing.id);
    if (options.baseRevision && options.baseRevision !== revisionOf(draft ?? existing)) throw new AdminError(CONFLICT);
    const previous = { slug: existing.slug, tags: existing.tags };

    if (existing.status === 'published' && !options.live) {
        // Protect the draft's images as well as the live ones, before the draft refers to them
        await syncPostMedia(existing.id, mediaIdsOf(pickContent(existing), content));
        const { error } = await supabaseAdmin.from('post_drafts').upsert({ post_id: existing.id, fields: content, updated_at: new Date().toISOString() }, { onConflict: 'post_id' });
        if (error) {
            if (missingTable(error)) throw new AdminError('Drafts for live posts need database migration 013. Nothing was changed.');
            throw new Error(`draft write failed: ${error.message}`);
        }
        return { post: existing, previous, revision: revisionOf(content), draft: true };
    }

    // `updated_at` guards the gap between the read above and this write
    const { data, error } = await supabaseAdmin.from('posts').update(fields).eq('id', existing.id).eq('updated_at', existing.updated_at).select(POST_COLUMNS).maybeSingle();
    if (error) throw mapWriteError(error);
    if (!data) throw new AdminError(CONFLICT);
    const post = data as Post;
    await syncPostMedia(post.id, mediaIdsOf(content));
    await deleteDraft(post.id);
    if (existing.published_at && existing.slug !== post.slug) await recordRedirect(post.id, existing.slug, post.slug);
    return { post, previous, revision: revisionOf(content), draft: false };
}

function mapWriteError(error: { code?: string; message: string }) {
    if (error.code === '23505') return new AdminError('That URL slug is already used by another post.', 'slug');
    return new Error(`post write failed: ${error.message}`);
}

/** Publish (keeping the original publish date if it was published before). */
export async function setPublished(admin: AdminUser, id: string, published: boolean): Promise<Post> {
    const existing = await getPostById(admin, id);
    if (!existing) throw new AdminError('This post no longer exists.');
    const patch = published
        ? { status: 'published' as const, published_at: existing.published_at ?? new Date().toISOString() }
        : { status: 'draft' as const };
    const { data, error } = await supabaseAdmin.from('posts').update(patch).eq('id', id).select(POST_COLUMNS).single();
    if (error) throw new Error(`publish failed: ${error.message}`);
    return data as Post;
}

export async function deletePost(admin: AdminUser, id: string): Promise<Pick<Post, 'slug' | 'tags'> | null> {
    const existing = await getPostById(admin, id);
    if (!existing) return null;
    const { error } = await supabaseAdmin.from('posts').delete().eq('id', id); // post_media cascades
    if (error) throw new Error(`delete failed: ${error.message}`);
    return { slug: existing.slug, tags: existing.tags };
}
