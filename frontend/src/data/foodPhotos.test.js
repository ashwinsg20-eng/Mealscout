import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { PHOTOS, photoFor } from './foodPhotos.js';
import { PHOTO_CREDITS, LICENCES } from './photoCredits.js';

const SHOWS_MEAT_OR_EGG = /chicken|burger$|biryani|egg|omelette|^roll$|^sandwich$/;

describe('dish photos', () => {
  it('never puts a meat or egg photo on a vegetarian dish', () => {
    const dishes = ['Paneer Biryani', 'Veg Dum Biryani', 'Aloo Tikki Burger', 'Paneer Kathi Roll', 'Bombay Masala Toast Sandwich', 'Veg Manchurian', 'Butter Naan', 'Mushroom Tikka', 'Sprout Salad', 'Dal Makhani', 'Some New Dish'];
    const cats = ['biryani', 'burgers', 'rolls', 'sandwiches', 'chinese', 'healthy food', 'breakfast', undefined];
    for (const diet of ['veg', 'vegan', 'jain']) for (const dish of dishes) for (const category of cats) {
      const p = photoFor({ dish, category, diet });
      if (p && p !== 'veg-burger') expect(p, `${dish}/${category}`).not.toMatch(SHOWS_MEAT_OR_EGG);
    }
  });
  it('picks the close match and falls back to the category', () => {
    expect(photoFor({ dish: 'Mysore Masala Dosa', diet: 'veg' })).toBe('masala-dosa');
    expect(photoFor({ dish: 'Chicken Hyderabadi Biryani', diet: 'non-veg' })).toMatch(/biryani/);
    expect(photoFor({ dish: 'Bombay Masala Toast Sandwich', diet: 'veg' })).toBe('toast');
    expect(photoFor({ dish: 'Masala Omelette', diet: 'egg' })).toBe('omelette');
    expect(photoFor({ dish: 'Paneer Butter Masala', diet: 'veg' })).toBe('paneer');
    expect(photoFor({ dish: 'Chef special', category: 'pizza' })).toBe('pizza');
    expect(photoFor({ dish: 'Chef special' })).toBeNull();
  });
  it('has a file for every photo and a licence link for every source', () => {
    for (const [k, [, , max = 640]] of Object.entries(PHOTOS)) for (const s of [320, 640, 1000].filter((x) => x <= max)) expect(existsSync(`public/img/food/${k}-${s}.webp`), `${k}-${s}`).toBe(true);
    for (const c of PHOTO_CREDITS) expect(LICENCES[c.licence], c.photo).toBeTruthy();
  });
});
