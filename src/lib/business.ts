export const business = {
  legalName: "Satwika Book Store",
  email: "satwikabookstore@gmail.com",
  phone: "+91 73873 60311",
  /** WhatsApp number in international format, digits only. */
  whatsapp: "917507744923",
  addressLines: [
    "Book Market Road",
    "Pune, Maharashtra 411001",
    "India",
  ],
};

export const businessAddress = `${business.legalName}, ${business.addressLines.join(", ")}`;
