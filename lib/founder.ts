export type Founder = {
  name: string;
  designation: string;
  quote: string;
  image: string;
};

// Placeholder copy is intentional until the owner supplies their own words.
// Only the name has been confirmed: Eliza, Founder.
export const defaultFounder: Founder = {
  name: "Eliza",
  designation: "Founder",
  quote: "We believe every woman deserves a piece that feels personal — beautiful in form, effortless in function.",
  image: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=900&q=85",
};
