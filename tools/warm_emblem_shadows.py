"""Color-only emblem correction. Requires Pillow and numpy.

Run with ORIGINAL asset directory and OUTPUT directory. Never use corrected
assets as input: the operation intentionally is not cumulative/idempotent.
Coordinates protect each character's accessories; geometry and alpha are kept.
"""
import argparse
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

# Body polygons, protected accessory polygons, and softly protected blush ovals.
REGIONS = {
    'title-chick': ([], [[(77,278),(153,254),(160,263),(173,264),(204,363),(200,372),(130,394),(112,388),(101,372),(92,316),(77,293)]], [(148,208,187,247),(317,214,359,255)]),
    'title-collector': ([[(35,172),(128,125),(192,120),(285,143),(327,136),(405,172),(482,292),(480,440),(300,490),(80,470),(26,340)]], [
        [(45,175),(120,176),(148,209),(150,254),(121,281),(112,307),(111,343),(95,362),(80,352),(85,285),(53,269),(40,220)],
        [(109,259),(156,272),(207,286),(236,298),(262,281),(380,255),(405,265),(417,307),(397,333),(401,370),(420,377),(402,389),(351,401),(325,386),(272,396),(252,341),(241,326),(230,345),(218,363),(210,383),(190,394),(105,367)],
        [(232,349),(238,349),(242,353),(242,361),(238,365),(231,364),(227,360),(228,353)],[(231,377),(238,377),(241,381),(240,387),(236,391),(230,390),(226,386),(227,380)]
    ], [(144,221,174,250),(311,221,341,249)]),
    'title-holic': ([[(92,74),(198,27),(324,20),(359,137),(363,185),(402,184),(423,141),(458,136),(480,194),(452,282),(373,292),(358,344),(330,342),(310,332),(289,336),(264,328),(247,335),(226,327),(212,332),(190,324),(171,326),(151,321),(143,326),(131,318),(125,330),(62,324),(45,224)]], [], [(226,132,269,155)]),
    'title-dictionary': ([[(120,167),(148,141),(205,160),(226,169),(296,169),(358,145),(387,166),(390,213),(408,238),(418,282),(390,308),(345,327),(249,331),(217,314),(184,307),(150,315),(116,304),(88,274),(88,232),(115,212)],[(130,348),(151,353),(164,383),(164,413),(120,418),(111,392)],[(377,313),(413,320),(424,350),(410,395),(379,420),(327,426),(308,411),(310,391),(342,367),(364,343)]], [], [(159,231,194,263),(319,232,354,264)]),
    'achievement-king': ([[(127,162),(204,118),(277,128),(349,150),(380,199),(388,262),(367,274),(336,268),(315,291),(298,304),(213,297),(191,279),(169,270),(140,257),(124,226)],[(143,310),(192,303),(232,308),(246,328),(268,329),(276,312),(304,312),(329,337),(364,342),(358,379),(326,410),(179,403),(143,369)]], [[(168,180),(220,198),(281,218),(367,216),(370,243),(352,254),(300,257),(267,247),(245,243),(217,239),(188,225),(175,211)]], [(181,233,216,259),(316,250,348,274)]),
    'achievement-madness-max': ([[(141,218),(184,163),(220,140),(281,137),(316,158),(357,207),(368,276),(383,308),(405,350),(397,385),(369,400),(342,419),(317,435),(173,443),(148,406),(108,377),(108,330),(132,299)]], [[(142,244),(182,263),(256,273),(321,265),(362,241),(362,266),(348,291),(314,308),(285,315),(244,312),(214,310),(178,298),(155,278)]], [(175,305,207,331),(302,303,334,332)]),
    'achievement-reborn': ([[(165,291),(187,241),(217,209),(254,201),(288,213),(315,246),(340,304),(344,351),(324,389),(290,407),(216,407),(178,382),(163,335)]], [], []),
    'achievement-success': ([[(113,143),(149,81),(225,45),(229,22),(302,23),(309,54),(349,81),(379,127),(397,200),(386,236),(365,244),(302,248),(228,244),(195,239),(162,233),(135,238),(118,223)]], [[(150,150),(181,140),(204,135),(244,138),(263,151),(284,148),(304,138),(344,137),(366,145),(379,145),(382,153),(372,158),(365,186),(352,197),(322,199),(301,194),(291,178),(280,158),(264,161),(254,185),(241,194),(216,197),(192,189),(182,177),(176,154),(154,158)]], [(181,174,222,207),(329,173,369,206)]),
    'achievement-teacher-blessing': ([[(163,296),(178,256),(204,228),(231,215),(233,201),(276,199),(283,220),(309,235),(331,266),(345,302),(350,332),(334,347),(305,354),(219,355),(179,348),(160,331)]], [[(175,274),(209,283),(253,288),(300,282),(336,273),(335,300),(317,314),(279,319),(247,310),(227,314),(200,310),(180,299)]], [(192,311,217,334),(292,308,316,332)]),
    'title-predator': ([[(126,121),(163,71),(224,46),(236,20),(287,22),(302,49),(349,72),(382,118),(412,177),(431,226),(425,274),(409,301),(357,316),(221,306),(176,291),(130,282),(110,257),(103,208)]], [], [(162,117,199,137),(310,124,341,147)]),
}

def correct(im, regions):
    bodies, accessories, blushes = regions
    a = np.asarray(im).copy()
    rgb = a[:, :, :3].astype(float) / 255
    v = rgb.max(axis=2)
    body = Image.new('L', im.size, 0 if bodies else 255)
    for polygon in bodies:
        ImageDraw.Draw(body).polygon(polygon, fill=255)
    # Feather inward only: never affect pixels outside the selected body.
    coverage = np.asarray(body, dtype=float) / 255
    coverage *= np.asarray(body.filter(ImageFilter.GaussianBlur(2)), dtype=float) / 255
    protected = Image.new('L', im.size)
    for polygon in accessories:
        ImageDraw.Draw(protected).polygon(polygon, fill=255)
    cheeks = Image.new('L', im.size)
    for oval in blushes:
        ImageDraw.Draw(cheeks).ellipse(oval, fill=255)
    ratio = rgb[:, :, 2] / np.maximum(rgb[:, :, 1], .01)
    mask = np.clip((ratio - .48) / .42, 0, 1)
    mask = mask * mask * (3 - 2 * mask)
    mask *= np.clip((v - .25) / .25, 0, 1)
    mask *= coverage * (1 - np.asarray(protected) / 255)
    mask *= 1 - np.asarray(cheeks.filter(ImageFilter.GaussianBlur(8))) / 255
    y = np.minimum(rgb @ np.array([.2126, .7152, .0722]) + .09, 1)
    target = np.clip(np.stack([y + .19, y + .025, y - .20], axis=-1), 0, 1)
    b = a.copy()
    b[:, :, :3] = np.round(np.clip(rgb * (1-mask[:, :, None]) + target * mask[:, :, None], 0, 1) * 255).astype('uint8')
    assert np.array_equal(a[:, :, 3], b[:, :, 3]), 'Alpha must remain identical'
    untouched = (np.asarray(protected) == 255) | (np.asarray(body) == 0)
    assert np.array_equal(a[untouched], b[untouched]), 'Accessories/background must remain identical'
    return Image.fromarray(b)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('originals', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    assert args.originals.resolve() != args.output.resolve(), 'Keep originals separate'
    args.output.mkdir(parents=True, exist_ok=True)
    for name, regions in REGIONS.items():
        im = Image.open(args.originals / (name + '.png')).convert('RGBA')
        assert im.size == (512, 512), 'Masks require original 512px assets'
        correct(im, regions).save(args.output / (name + '.png'), optimize=True)
        print(name + ': alpha and protected pixels verified')
