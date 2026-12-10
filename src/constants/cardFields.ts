/** The details kept for each card, in the order they are shown (scan form and edit form) */
export const CARD_FIELDS: {
  key: "company" | "phone" | "email" | "website";
  label: string;
  type?: string;
  // Plain text boxes (with the email / web keyboard on phones): the strict "url" and "email"
  // types would block saving "www.abc.com" or a slightly misread address
  inputMode?: "email" | "url";
  /** Must be filled before a card can be saved */
  required?: boolean;
}[] = [
  { key: "company", label: "Company", required: true },
  { key: "phone", label: "Phone", type: "tel", required: true },
  { key: "email", label: "Email", inputMode: "email" },
  { key: "website", label: "Website", inputMode: "url" },
];
