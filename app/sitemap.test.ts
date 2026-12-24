import sitemap from './sitemap';
import business from '../data/business.json';

describe('sitemap', () => {
  it('lists every public page on the business website', () => {
    const urls = sitemap().map((entry) => entry.url);
    const base = business.website.replace(/\/+$/, '');
    expect(urls).toEqual([
      `${base}/`,
      `${base}/flash`,
      `${base}/custom-design`,
      `${base}/portfolio`,
      `${base}/pricing`,
      `${base}/about`,
      `${base}/contact`,
      `${base}/policies`,
    ]);
  });

  it('leaves out admin pages', () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls.some((u) => /\/(admin|dashboard|gallery|uploads)/.test(u))).toBe(false);
  });
});
