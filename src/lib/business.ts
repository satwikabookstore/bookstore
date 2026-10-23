export const business = {
  legalName: "Snacelace Jewelry Ltd.",
  email: "support@snacelace.com",
  addressLines: [
    "No. 814, 16th Main Rd",
    "Near MICO Layout",
    "Lakshmi Layout, 2nd Stage",
    "BTM Layout",
    "Near police station",
    "Bengaluru, Karnataka 560076",
  ],
};

export const businessAddress = `${business.legalName}, ${business.addressLines.join(", ")}`;
