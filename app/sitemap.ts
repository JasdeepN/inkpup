import type { MetadataRoute } from 'next';
import business from '../data/business.json';

const PUBLIC_PATHS = ['/', '/flash', '/custom-design', '/portfolio', '/pricing', '/about', '/contact', '/policies'];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = business.website.replace(/\/+$/, '');
  return PUBLIC_PATHS.map((path) => ({
    url: path === '/' ? `${base}/` : `${base}${path}`,
    changeFrequency: 'weekly',
    priority: path === '/' ? 1 : 0.7,
  }));
}
