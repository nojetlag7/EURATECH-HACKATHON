/** Rename the product here. Trademark and domain checks are NOT done. */
export const brand = {
  name: "Alouette",
  tagline: { en: "Your first steps in France, one at a time.", fr: "Vos premiers pas en France, un à la fois." },
  /** Under the name in the brand block. A motto, like the name, is not translated. */
  motto: "Pas à pas",
  description: "A plan, plain words and a document check for newcomers to France.",
  colours: {
    nuit: "#0B1045",
    encre: "#1B1FA3",
    papier: "#F5F5F8",
    brume: "#DFE1EA",
    graphite: "#2A2D45",
    surligneur: "#FF5FA8",
    encreClair: "#AAB6FF",
    rouge: "#E1000F",
    or: "#F5B301",
  },
} as const;
