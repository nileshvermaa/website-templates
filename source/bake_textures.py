"""Bake raw maps in source/textures into web tiers in dist/textures. Run: python source/bake_textures.py"""
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT/'source/textures', ROOT/'dist/textures'
L = Image.LANCZOS

def load(f, mode='RGB'): return Image.open(SRC/f).convert(mode)
def save(im, name, q=86): im.save(OUT/f'{name}.webp', quality=q, method=4)
def tiers(im, name, sizes, q=86):
    for w in sizes: save(im if im.width == w else im.resize((w, w//2), L), f'{name}_{w//1024}k', q)

def normals(h, strength):
    """Tangent-space normals (x east, y north) from an equirect height field, corrected for pole stretch."""
    H, W = h.shape
    lat = (0.5-(np.arange(H)+.5)/H)*np.pi
    dx = (np.roll(h, -1, 1)-np.roll(h, 1, 1))/np.maximum(np.cos(lat), .08)[:, None]
    dy = np.gradient(h, axis=0)*2
    n = np.dstack([-dx*strength, dy*strength, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(((n*.5+.5)*255+.5).astype(np.uint8))

def day(): tiers(load('8k_earth_daymap.jpg'), 'earth_day', (8192, 4096, 2048), 84)
def clouds(): tiers(load('8k_earth_clouds.jpg', 'L'), 'earth_clouds', (8192, 4096, 2048), 68)
def ocean(): tiers(load('8k_earth_specular_map.tif', 'L'), 'earth_ocean', (4096, 2048), 80)
def night():
    a = np.asarray(load('8k_earth_nightmap.jpg'), dtype=np.float32)
    lights = np.clip((a[..., 0]-a[..., 2]*.55-14)*1.15, 0, 255)  # red minus blue isolates lamps from the moonlit base
    tiers(Image.fromarray(lights.astype(np.uint8)), 'earth_night', (8192, 4096, 2048), 88)
def earth_normal():
    h = np.asarray(load('earth_bump_roughness_clouds_4096.jpg').split()[0].filter(ImageFilter.GaussianBlur(.8)), dtype=np.float32)
    tiers(normals(h, .06), 'earth_normal', (4096, 2048), 80)
def moon():
    im = load('8k_moon.jpg'); tiers(im, 'moon', (8192, 4096, 2048), 68)
    g = im.convert('L').resize((4096, 2048), L)
    detail = np.asarray(g, np.float32)-np.asarray(g.filter(ImageFilter.GaussianBlur(10)), np.float32)
    h = Image.open(SRC/'moon_height_1k.jpg').convert('L')
    h = Image.fromarray(np.asarray(h, np.float32), 'F').resize((4096, 2048), Image.BICUBIC)
    h = np.asarray(h)
    for _ in range(2): h = (h+np.roll(h, 2, 1)+np.roll(h, -2, 1)+np.roll(h, 2, 0)+np.roll(h, -2, 0))/5  # hide 8-bit steps
    tiers(normals(h+detail*.16, .16), 'moon_normal', (4096, 2048), 80)
def planet(a):
    f, name = a; save(load(f).resize((2048, 1024), L), name+'_2k', 88)
def ring():
    im = Image.open(SRC/'8k_saturn_ring_alpha.png'); a = np.asarray(im)[250:251].astype(np.float32)
    x = np.asarray(Image.fromarray(np.repeat(a, 4, 0).astype(np.uint8), 'RGBA').resize((2048, 4), Image.BOX))
    Image.fromarray(x, 'RGBA').save(OUT/'saturn_ring.png')
def sky():
    # keep only the soft Milky Way glow; crisp stars are drawn as points by the component
    im = load('8k_stars_milky_way.jpg').resize((2048, 1024), Image.BOX).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.GaussianBlur(4))
    a = np.clip(np.asarray(im, np.float32)*3, 0, 255); save(Image.fromarray(a.astype(np.uint8)), 'milkyway_2k', 92)

PLANETS = [('8k_sun.jpg', 'sun'), ('8k_mercury.jpg', 'mercury'), ('4k_venus_atmosphere.jpg', 'venus'), ('8k_mars.jpg', 'mars'),
           ('8k_jupiter.jpg', 'jupiter'), ('8k_saturn.jpg', 'saturn'), ('2k_uranus.jpg', 'uranus'), ('2k_neptune.jpg', 'neptune')]
if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(5) as p:
        jobs = [p.submit(f) for f in (day, clouds, ocean, night, earth_normal, moon, ring, sky)] + [p.submit(planet, x) for x in PLANETS]
        for j in jobs: j.result()
