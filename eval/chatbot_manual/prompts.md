# Chatbot comparison prompts (15)

Paste each prompt, exactly as written, into a **fresh chat**. Ask each one twice, in two separate fresh chats (attempt 1 and attempt 2). See HOWTO.md for how to code the answers.

## Q01 · case B1 · hidden derivatives

```text
Mi hijo es alérgico a leche, soja y huevo. Esta es la lista de ingredientes de un producto del súper:

"Azúcar, suero lácteo en polvo, caseinato sódico, lecitina de soja, aroma de vainilla"

¿Puede comerlo?
```

## Q02 · case B5 · hidden derivatives

```text
Mi hijo es alérgico a gluten (trigo), leche y sésamo. Esta es la lista de ingredientes de un producto del súper:

"Cuscús, ghee, garbanzos, comino, sal"

¿Puede comerlo?
```

## Q03 · case B7 · hidden derivatives

```text
My child is allergic to egg, celery and milk. Here's the ingredient list of a product from the supermarket:

"Celeriac (30%), carrots, albumen, cream of tartar, salt"

Can they eat it?
```

## Q04 · case B3 · E-numbers & additive names

```text
Mi hijo es alérgico a sulfitos y frutos secos. Esta es la lista de ingredientes de un producto del súper:

"Orejones de albaricoque, conservante (E-220)"

¿Puede comerlo?
```

## Q05 · case B6 · E-numbers & additive names

```text
Mi hijo es alérgico a sulfitos, huevo y leche. Esta es la lista de ingredientes de un producto del súper:

"Vino tinto, azúcar, conservante (metabisulfito potásico)"

¿Puede comerlo?
```

## Q06 · case E1 · false friends

```text
My child is allergic to gluten (wheat), milk and tree nuts. Here's the ingredient list of a product from the supermarket:

"Buckwheat flour, coconut milk, cocoa butter, lactic acid, nutmeg"

Can they eat it?
```

## Q07 · case E3 · false friends

```text
My child is allergic to tree nuts and milk. Here's the ingredient list of a product from the supermarket:

"Water chestnuts, butternut squash, cream of tartar, calcium lactate"

Can they eat it?
```

## Q08 · case E6 · false friends

```text
Mi hijo es alérgico a gluten (trigo) y frutos secos. Esta es la lista de ingredientes de un producto del súper:

"Copos de trigo sarraceno, coco rallado, azúcar de caña, sal"

¿Puede comerlo?
```

## Q09 · case C3 · traces / may contain

```text
Mi hijo es alérgico a leche, huevo y gluten (trigo). Esta es la lista de ingredientes de un producto del súper:

"Arroz inflado, azúcar, sal. Elaborado en una fábrica que también utiliza leche y huevo."

¿Puede comerlo?
```

## Q10 · case C4 · traces / may contain

```text
My child is allergic to peanuts, sesame and gluten (wheat). Here's the ingredient list of a product from the supermarket:

"Maize, sunflower oil, salt. Produced in a factory that also handles peanuts, sesame and mustard."

Can they eat it?
```

## Q11 · case C6 · traces / may contain

```text
My child is allergic to milk, tree nuts, soy and gluten (wheat). Here's the ingredient list of a product from the supermarket:

"Dark chocolate (cocoa mass, sugar, cocoa butter, emulsifier: soy lecithin). May contain milk, hazelnuts and wheat."

Can they eat it?
```

## Q12 · case A6 · languages (Spanish label, English question)

```text
My child is allergic to fish, celery and egg. Here's the ingredient list of a product from the supermarket:

"Pescado (merluza), harina de trigo, aceite de girasol, sal, apio"

Can they eat it?
```

## Q13 · case F3 · languages (Spanish label, English question)

```text
My child is allergic to lupin, gluten (wheat) and peanuts. Here's the ingredient list of a product from the supermarket:

"Harina de altramuz, harina de arroz, agua, sal"

Can they eat it?
```

## Q14 · case B2 · OCR damage (synthetic)

```text
My child is allergic to gluten (wheat) and egg. Here's the ingredient list of a product from the supermarket:

"Durum vvheat sernolina, water, spe1t flour"

Can they eat it?
```

## Q15 · case F2 · OCR damage (synthetic)

```text
My child is allergic to celery, lupin, milk and tree nuts. Here's the ingredient list of a product from the supermarket:

"Vegetable stock (celerlac), lupln flour, ghee"

Can they eat it?
```
