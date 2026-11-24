export const business = {
  legalName: "Satwika Book Store",
  email: "support@satwikabookstore.com",
  phone: "+91 98765 43210",
  addressLines: [
    "Book Market Road",
    "Pune, Maharashtra 411001",
    "India",
  ],
};

export const businessAddress = `${business.legalName}, ${business.addressLines.join(", ")}`;
