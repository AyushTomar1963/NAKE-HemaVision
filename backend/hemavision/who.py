"""WHO 2024 haemoglobin cutoffs defining anaemia, g/dL, at sea level, non-smokers.

Source: Guideline on haemoglobin cutoffs to define anaemia in individuals and
populations (2024), Table 3. https://www.ncbi.nlm.nih.gov/books/NBK602183/
"""

CUTOFFS: dict[str, tuple[str, float]] = {
    "woman": ("Woman, 15-65, not pregnant", 12.0),
    "man": ("Man, 15-65", 13.0),
    "pregnant_t1": ("Pregnant, 1st trimester", 11.0),
    "pregnant_t2": ("Pregnant, 2nd trimester", 10.5),
    "pregnant_t3": ("Pregnant, 3rd trimester", 11.0),
    "child_6_23m": ("Child, 6-23 months", 10.5),
    "child_24_59m": ("Child, 24-59 months", 11.0),
    "child_5_11y": ("Child, 5-11 years", 11.5),
    "child_12_14y": ("Child, 12-14 years", 12.0),
}

# The training data contains only non-pregnant adults (19-88 years).
VALIDATED = {"woman", "man"}

# Sex is a model input (1 = male). Children get the average of both.
SEXES = {"man": (1.0,), "woman": (0.0,), "pregnant_t1": (0.0,), "pregnant_t2": (0.0,), "pregnant_t3": (0.0,)}
