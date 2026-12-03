import { supabaseAdmin } from '../services/supabase';

/**
 * The current slug of a published post that used to live at `oldSlug`, or null. Needs the service role
 * (the table has no public policies), so it filters to published posts itself. Errors mean "no redirect".
 */
export async function redirectTargetFor(oldSlug: string): Promise<string | null> {
    try {
        const found = await supabaseAdmin.from('post_slug_redirects').select('post_id').eq('old_slug', oldSlug).maybeSingle();
        if (!found.data) return null;
        const post = await supabaseAdmin.from('posts').select('slug').eq('id', found.data.post_id).eq('status', 'published').maybeSingle();
        return (post.data?.slug as string | undefined) ?? null;
    } catch (error) {
        console.warn('[blog] redirect lookup failed:', error instanceof Error ? error.message : error);
        return null;
    }
}
