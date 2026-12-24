import { describe, expect, it } from "vitest";
import { createSeo, ldJson } from "../src/seo/seo.ts";

const site = {
  name: "Example Co",
  url: "https://example.com/",
  description: "We make examples.",
};

const LOGO = { url: "https://example.com/logo.png", width: 512, height: 512 };

describe("ldJson", () => {
  // The output goes inside <script type="application/ld+json">: a raw "<" lets content close the
  // tag and run its own script, and raw U+2028/U+2029 end the string in older parsers.
  it("escapes < and the line separators but parses back to the same data", () => {
    const graph = [
      {
        "@type": "Thing",
        name: "</script><script>alert(1)</script>",
        description: `a${String.fromCharCode(0x2028)}b${String.fromCharCode(0x2029)}c <!-- d`,
      },
    ];
    const out = ldJson(graph);
    expect(out).not.toContain("<");
    expect(out).not.toContain(String.fromCharCode(0x2028));
    expect(out).not.toContain(String.fromCharCode(0x2029));
    expect(JSON.parse(out)).toEqual({ "@context": "https://schema.org", "@graph": graph });
  });
});

describe("createSeo", () => {
  // Search engines join the graph's nodes by @id; a URL on the wrong host or a doubled slash
  // splits them apart or points canonical data at a page that doesn't exist.
  it("links every node by @id on the live origin, with or without a trailing slash", () => {
    for (const url of ["https://example.com", "https://example.com/"]) {
      const seo = createSeo({ ...site, url });
      expect(seo.orgId).toBe("https://example.com/#organization");
      expect(seo.websiteId).toBe("https://example.com/#website");
      expect(seo.abs("/services/")).toBe("https://example.com/services/");
      expect(seo.websiteLd()).toMatchObject({
        "@id": "https://example.com/#website",
        url: "https://example.com/",
        publisher: { "@id": "https://example.com/#organization" },
      });
      expect(
        seo.webPageLd({ path: "/about/", title: "About", description: "About us" }),
      ).toMatchObject({
        "@id": "https://example.com/about/",
        url: "https://example.com/about/",
        isPartOf: { "@id": "https://example.com/#website" },
      });
      expect(
        seo.breadcrumbLd([
          { name: "Home", path: "/" },
          { name: "Services", path: "/services/" },
        ]).itemListElement,
      ).toEqual([
        { "@type": "ListItem", position: 1, name: "Home", item: "https://example.com/" },
        {
          "@type": "ListItem",
          position: 2,
          name: "Services",
          item: "https://example.com/services/",
        },
      ]);
    }
  });

  // The name counts as whole words. Matching any substring leaves pages with no site name in
  // search results; missing a real mention repeats the name in the title.
  it("adds the site name to a title unless the title already names the site", () => {
    const titled = (name: string, title: string) => createSeo({ ...site, name }).pageTitle(title);

    for (const [name, title] of [
      ["Brand Standard", "Brand Standards Explained"],
      ["Brand Standard", "Rebrand Standard"],
      // Regex characters in the name are literal: "." isn't any character.
      ["A.B (Co)", "AxB (Co) News"],
      // An accented letter continues the word, though \b would end it there.
      ["Caf", "Café Guide"],
      ["Example Co", `A long title ${"x".repeat(200)}`],
    ] as const)
      expect(titled(name, title)).toBe(`${title} | ${name}`);

    for (const [name, title] of [
      ["Brand Standard", "Brand Standard vs. a Freelancer"],
      ["Brand Standard", "About Brand Standard: Our Studio"],
      ["Brand Standard", "“Great” | Brand Standard Review"],
      ["A.B (Co)", "About A.B (Co)"],
      ["C++", "C++ Guide"],
      ["Élan Café", "Chez Élan Café: Menu"],
    ] as const)
      expect(titled(name, title)).toBe(title);
  });

  // Search results cut long titles, so the name is dropped before the page's own words are.
  it("leaves the site name off only when the full title passes titleMaxLength", () => {
    const full = "About | Example Co";
    const about = (titleMaxLength: number) =>
      createSeo({ ...site, titleMaxLength }).pageTitle("About");
    expect(about(full.length)).toBe(full);
    expect(about(full.length - 1)).toBe("About");
  });

  // A page's own choice beats the site's limit, but never repeats a name already in the title.
  it("lets a page add or leave off the site name whatever its length", () => {
    const limited = createSeo({ ...site, titleMaxLength: 10 });
    expect(limited.pageTitle("About", true)).toBe("About | Example Co");
    expect(limited.pageTitle("About", undefined)).toBe("About");
    expect(limited.pageTitle("Why Example Co", true)).toBe("Why Example Co");
    for (const seo of [createSeo(site), createSeo({ ...site, titleMaxLength: 60 })]) {
      expect(seo.pageTitle("About", false)).toBe("About");
      expect(seo.pageTitle("About", undefined)).toBe("About | Example Co");
    }
  });

  // Empty or made-up values (an email of undefined, a price on a quoted service) end up in
  // search results as facts about the business.
  it("leaves out what the site didn't give and fills the documented defaults", () => {
    const bare = createSeo(site);
    const org = bare.organizationLd({ logo: LOGO });
    expect(org["@type"]).toBe("Organization");
    // Search engines read the logo's size from the ImageObject; a bare URL string loses it.
    expect(org.logo).toEqual({ "@type": "ImageObject", ...LOGO });
    expect(org.image).toBe(LOGO.url);
    expect(org).not.toHaveProperty("email");
    expect(org).not.toHaveProperty("sameAs");
    expect(bare.websiteLd().inLanguage).toBe("en-US");

    const quoted = bare.serviceLd({ path: "/audit/", name: "Audit", description: "An audit" });
    expect(quoted).not.toHaveProperty("offers");
    expect(quoted.areaServed).toBe("US");
    // A price of 0 is a real price, not a missing one.
    expect(bare.serviceLd({ path: "/free/", name: "Free", description: "Free", price: 0 })).toEqual(
      expect.objectContaining({
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
          url: "https://example.com/free/",
        },
      }),
    );

    const full = createSeo({
      ...site,
      email: "hi@example.com",
      social: [{ href: "https://social.example/example" }],
      language: "fr-CA",
      organizationType: "LocalBusiness",
    });
    expect(full.organizationLd({ logo: LOGO, extra: { telephone: "+1-555-0100" } })).toMatchObject({
      "@type": "LocalBusiness",
      email: "hi@example.com",
      sameAs: ["https://social.example/example"],
      telephone: "+1-555-0100",
    });
    // A site can put its logo at a fixed address in place of the built one.
    const fixed = { logo: "https://example.com/fixed.png", image: "https://example.com/card.png" };
    expect(full.organizationLd({ logo: LOGO, extra: fixed })).toMatchObject(fixed);
    expect(full.webPageLd({ path: "/", title: "Home", description: "Home" }).inLanguage).toBe(
      "fr-CA",
    );
  });

  // A business's address, hours and phone are what local search shows; a wrong schema.org
  // shape drops them, and an empty field would be published as a fact.
  it("adds a business's details in schema.org shape, and none without a business", () => {
    const address = {
      street: "1 Main St",
      locality: "Town",
      region: "ME",
      postalCode: "04000",
      country: "US",
    };
    const seo = createSeo({
      ...site,
      organizationType: "Plumber",
      business: {
        address,
        phone: "+1-555-555-0100",
        hours: [
          { days: ["Monday", "Tuesday"], opens: "09:00", closes: "17:00" },
          { days: ["Saturday"], opens: "10:00", closes: "12:00" },
        ],
        areaServed: ["Town", "County"],
        geo: { latitude: 44.1, longitude: -70.2 },
        map: "https://maps.example/place",
        priceRange: "$$",
      },
    });
    const org = seo.organizationLd({ logo: LOGO, extra: { telephone: "+1-555-555-0199" } });
    expect(org).toMatchObject({
      "@type": "Plumber",
      address: {
        "@type": "PostalAddress",
        streetAddress: "1 Main St",
        addressLocality: "Town",
        addressRegion: "ME",
        postalCode: "04000",
        addressCountry: "US",
      },
      // `extra` wins over the business's own value.
      telephone: "+1-555-555-0199",
      openingHoursSpecification: [
        {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: ["Monday", "Tuesday"],
          opens: "09:00",
          closes: "17:00",
        },
        {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: ["Saturday"],
          opens: "10:00",
          closes: "12:00",
        },
      ],
      areaServed: ["Town", "County"],
      geo: { "@type": "GeoCoordinates", latitude: 44.1, longitude: -70.2 },
      hasMap: "https://maps.example/place",
      priceRange: "$$",
    });

    const bare = createSeo({ ...site, business: { address, hours: [], areaServed: [] } });
    const minimal = bare.organizationLd({ logo: LOGO });
    expect(minimal.address).toMatchObject({ "@type": "PostalAddress" });
    for (const key of [
      "telephone",
      "openingHoursSpecification",
      "areaServed",
      "geo",
      "hasMap",
      "priceRange",
    ])
      expect(minimal, key).not.toHaveProperty(key);

    const plain = createSeo(site).organizationLd({ logo: LOGO });
    for (const key of ["address", "telephone", "openingHoursSpecification", "areaServed", "geo"])
      expect(plain, key).not.toHaveProperty(key);
  });

  // abs() feeds canonical URLs and @ids: a path that resolves to another host would point
  // search engines at someone else's site, so it throws instead.
  it("throws for a path that would leave the live origin and resolves plain paths on it", () => {
    const seo = createSeo(site);
    for (const path of ["//blog/post", "https://other.example/x", "/\\evil.com"]) {
      expect(() => seo.abs(path), path).toThrow(/^@siratik\/astro-kit seo: .*is not a path on/);
    }
    expect(seo.abs("/a/")).toBe("https://example.com/a/");
    expect(seo.abs("a/")).toBe("https://example.com/a/");
  });
});
