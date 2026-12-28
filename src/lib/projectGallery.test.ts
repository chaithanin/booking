import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { PROJECT_GALLERIES, projectGalleryOf } from './projectGallery';

describe('projectGalleryOf', () => {
  it('Love it has the 20 project photos, in order, each with Thai and English captions', () => {
    const photos = projectGalleryOf('Project LOVEIT');
    expect(photos).toHaveLength(20);
    expect(photos[0].src).toBe('/LOVEIT-GALLERY/01.webp');
    expect(photos[19].src).toBe('/LOVEIT-GALLERY/20.webp');
    for (const p of photos) { expect(p.th.length).toBeGreaterThan(0); expect(p.en.length).toBeGreaterThan(0); }
    expect(new Set(photos.map((p) => p.src)).size).toBe(20);
  });
  it('matches the project name in any case and spelling of the name', () => {
    expect(projectGalleryOf('love it wongamat')).toHaveLength(20);
  });
  it('City Garden Tower has its 20 photos and the other City Garden projects do not', () => {
    const photos = projectGalleryOf('Project CITY GARDEN TOWER');
    expect(photos).toHaveLength(20);
    expect(photos[0].src).toBe('/CGT-GALLERY/01.webp');
    expect(projectGalleryOf('CITY GARDEN PATTAYA')).toEqual([]);
    expect(projectGalleryOf('CITY GARDEN PATTAYA')).toEqual([]);
  });
  it('City Garden Pratumnak has its 21 photos', () => {
    const photos = projectGalleryOf('Project CITY GARDEN PRATUMNAK');
    expect(photos).toHaveLength(21);
    expect(photos[20].src).toBe('/CGP-GALLERY/21.webp');
    expect(projectGalleryOf('CITY GARDEN PATTAYA')).toEqual([]);
  });
  it('City Garden Tropicana has its 20 photos', () => {
    const photos = projectGalleryOf('Project CITY GARDEN TROPICANA');
    expect(photos).toHaveLength(20);
    expect(photos[19].src).toBe('/CGTR-GALLERY/20.webp');
  });
  it('Harmonia has its 13 renders and City Garden Pattaya (no set) stays empty', () => {
    const photos = projectGalleryOf('HARMONIA CITY GARDEN PATTAYA');
    expect(photos).toHaveLength(13);
    expect(photos[12].src).toBe('/HARMONIA-GALLERY/13.webp');
    expect(projectGalleryOf('CITY GARDEN PATTAYA')).toEqual([]);
  });
  it('Marina Golden Bay has its 10 images', () => {
    const photos = projectGalleryOf('MARINA GOLDEN BAY VICTORIA');
    expect(photos).toHaveLength(10);
    expect(photos[9].src).toBe('/MARINA-GALLERY/10.webp');
  });
  it('Olympus has its 19 photos', () => {
    const photos = projectGalleryOf('OLYMPUS');
    expect(photos).toHaveLength(19);
    expect(photos[18].src).toBe('/OLYMPUS-GALLERY/19.webp');
  });
  it('Paradise Ocean View has its 49 photos', () => {
    const photos = projectGalleryOf('PARADISE OCEAN VIEW');
    expect(photos).toHaveLength(49);
    expect(photos[48].src).toBe('/PARADISE-GALLERY/49.webp');
  });
  it('The Cloud has its 19 photos', () => {
    const photos = projectGalleryOf('THE CLOUD PATTAYA');
    expect(photos).toHaveLength(19);
    expect(photos[18].src).toBe('/CLOUD-GALLERY/19.webp');
  });
  it('projects without a set get nothing', () => {
    expect(projectGalleryOf('CITY GARDEN PATTAYA')).toEqual([]);
    expect(projectGalleryOf('')).toEqual([]);
    expect(projectGalleryOf(undefined)).toEqual([]);
  });
  it('every listed photo exists in public/', () => {
    for (const g of PROJECT_GALLERIES) for (const p of g.photos) expect(existsSync(`public${p.src}`), p.src).toBe(true);
  });
});
