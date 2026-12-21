# Real-photo benchmark: how to collect it

The 40-case benchmark uses synthetic renders. This folder holds the real test: **30 or more phone photos of
real packets**, labelled by hand. Never add a photo you didn't take yourselves, and never edit a photo
to make it read better.

## Taking the photos

- Use real products from a Spanish supermarket. Mix Spanish-only packets with multilingual ones.
- Aim for roughly: 10 with milk, egg or gluten derivatives (caseinato, suero, albúmina...), 8 with
  "puede contener" / "trazas" lines, 5 with E-numbers, 5 without any EU allergen, and a few awkward ones (curved bags,
  glossy film, small print). Don't pick only easy packets.
- Photograph the **ingredient panel** the way a parent would in the aisle: handheld, no tripod, normal light.
  Take one photo per packet and don't retake it to get a better result. If the app asks for a retake, that counts.
- Save each photo as `photos/<barcode or short-name>.jpg`. Strip GPS data if your phone adds it.

## Labelling (ground_truth.csv)

Labelling happens **before** anyone runs the app on that photo. One row per photo:

| Column | Example | Rule |
|---|---|---|
| `photo` | `8410076472885.jpg` | File name in `photos/` |
| `barcode` | `8410076472885` | Digits under the barcode, or empty |
| `language` | `es` / `en` / `es+pt` | Language(s) of the ingredient panel |
| `allergens_contained` | `Gluten;Milk` | EU-14 keys from the **printed label** (bold words + derivatives) |
| `allergens_may_contain` | `Nuts` | From "puede contener / trazas / elaborado en una fábrica que..." |
| `labelled_by` | `Martina` | Who read the physical label |
| `date_taken`, `phone`, `notes` | | Optional |

EU-14 keys: `Gluten Crustaceans Eggs Fish Peanuts Soy Milk Nuts Celery Mustard Sesame Sulphites Lupin Molluscs`.
Ideally a second person checks each row against the packet.

## Running it

```bash
python -m eval.runner --real-photos            # offline; add --live to allow Open Food Facts lookups
```

Results go to `eval/results/real_photos.json`: recall, false alarms, gate rejections and the OCR text of every photo.
