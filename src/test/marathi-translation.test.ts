import { afterEach, describe, expect, it } from "vitest";
import { applyMarathiFallback, restoreEnglishContent } from "@/lib/marathi-translation";

describe("Marathi storefront fallback", () => {
  afterEach(() => {
    restoreEnglishContent();
    document.body.innerHTML = "";
  });

  it("translates visible storefront copy and restores English", () => {
    document.body.innerHTML = `
      <h1>The right book can change your <span>future.</span></h1>
      <input placeholder="Search books, authors, publishers or ISBN" />
      <div class="notranslate">English</div>
    `;

    applyMarathiFallback();

    expect(document.body.textContent).toContain("योग्य पुस्तक तुमचे");
    expect(document.body.textContent).toContain("भविष्य बदलू शकते.");
    expect(document.querySelector("input")?.placeholder).toBe("पुस्तके, लेखक, प्रकाशक किंवा ISBN शोधा");
    expect(document.querySelector(".notranslate")?.textContent).toBe("English");

    restoreEnglishContent();

    expect(document.body.textContent).toContain("The right book can change your");
    expect(document.querySelector("input")?.placeholder).toBe("Search books, authors, publishers or ISBN");
  });
});
