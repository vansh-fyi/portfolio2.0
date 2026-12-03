import { revisionOf } from '../revision';

const post = { slug: 'a', title: 'A', excerpt: null, body_md: 'body', tags: ['x'], seo_title: null, seo_description: null, cover_media_id: null };

describe('revisionOf', () => {
    it('ignores columns that are not editable content', () => {
        expect(revisionOf({ ...post, updated_at: 'later', ursa_indexed_at: 'now' } as typeof post)).toBe(revisionOf(post));
    });

    it('changes when the content changes', () => {
        expect(revisionOf({ ...post, body_md: 'other' })).not.toBe(revisionOf(post));
    });
});
