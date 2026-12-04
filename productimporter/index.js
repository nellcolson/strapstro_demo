import { readFile } from "fs/promises";
import slug from "slug";

const SERVER_URL = process.env.STRAPI_URL;

const init = async () => {
  if (!SERVER_URL) {
    console.error(
      "STRAPI_URL is not set. Copy .env.example to .env and fill in the URL of your Strapi server."
    );
    return;
  }

  console.log(`Here we go! Importing into ${SERVER_URL}`);

  const products = await getProducts();
  const categories = getUniqueCategories(products);
  const strapiCategories = await insertCategories(categories);

  if (strapiCategories.some((c) => c.error)) {
    console.error(
      "Not all categories were inserted, so the products are skipped. Check the category content type and the permissions, remove the partially imported data and try again."
    );
    return;
  }

  insertProducts(products, strapiCategories);
};

const getUniqueCategories = (products) => [
  ...new Set(products.map((p) => p.category)),
];

const insertCategories = (categories) =>
  Promise.all(
    categories.map(async (category) => {
      try {
        const result = await fetch(`${SERVER_URL}/api/categories`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            data: {
              name: category,
              slug: slug(category),
            },
          }),
        }).then((r) => r.json());

        if (result.error) {
          console.error(`Error inserting category ${category}:`, result.error);
        }

        return result;
      } catch (e) {
        console.error(`Failed to insert category ${category}:`, e);
        throw e;
      }
    })
  );

const insertProducts = async (products, strapiCategories) => {
  for (const product of products) {
    try {
      const { id, title, price, description, category, rating } = product;

      const data = {
        title,
        price,
        description,
        rating: rating.rate,
        category: strapiCategories.find((c) => c.data.name === category).data
          .id,
      };

      const result = await fetch(`${SERVER_URL}/api/products`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ data }),
      }).then((r) => r.json());

      if (result.error) {
        console.error(`Error inserting product ${title}:`, result.error);
        continue;
      }

      console.log(`Product ${title} created with ID ${result.data.id}`);

      try {
        const form = new FormData();

        // The fakestore images are too small for responsive images, so we
        // upload our own large photo for this product from the images folder
        const photo = await readFile(new URL(`./images/${id}.jpg`, import.meta.url));
        const blob = new Blob([photo], { type: "image/jpeg" });
        form.append("files", blob, `${id}.jpg`);
        form.append("ref", "api::product.product");
        form.append("refId", result.data.id);
        form.append("field", "image");

        await fetch(`${SERVER_URL}/api/upload`, {
          method: "post",
          body: form,
        });

        console.log(`Image uploaded for product ${title}`);
      } catch (imageError) {
        console.error(
          `Failed to upload image for product ${title}:`,
          imageError.message
        );
      }

      console.log(`Product ${title} inserted successfully!`);
    } catch (e) {
      console.error(
        `Failed to insert product ${product.title || "unknown"}:`,
        e.message
      );
    }
  }
};

const getProducts = () =>
  fetch("https://fakestoreapi.com/products").then((r) => r.json());

init();
