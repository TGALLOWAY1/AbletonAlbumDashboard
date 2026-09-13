import { test, expect } from "@playwright/test";
test("create, swap and reload a real macro", async({page})=>{
  await page.goto("/macromap");
  await expect(page.getByText("Saved locally",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Create your first rack"}).click();
  await page.getByLabel("Name",{exact:true}).fill("Bass Movement");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await page.getByRole("button",{name:"Slot 3: Empty",exact:true}).click();
  await page.getByLabel("Name",{exact:true}).fill("Growl");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await page.getByRole("button",{name:"Move to slot…"}).click();
  await page.getByTestId("macro-grid").last().getByRole("button",{name:"Slot 6: Empty",exact:true}).click();
  await expect(page.getByRole("button",{name:"Slot 6: Growl",exact:true})).toBeVisible();
  await expect(page.getByText("Saved locally",{exact:true})).toBeVisible();
  await page.reload();
  await page.getByRole("button",{name:/Bass Movement/}).click();
  await expect(page.getByRole("button",{name:"Slot 6: Growl",exact:true})).toBeVisible();
  await expect(page.getByTestId("macro-grid").first().locator("button")).toHaveCount(16);
});
