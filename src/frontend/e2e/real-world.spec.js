import { test, expect } from '@playwright/test';

async function waitForAppReady(page) {
  await expect(page.getByRole('heading', { name: 'Tổng quan vận hành' })).toBeVisible();
  await expect(page.getByTestId('dataset-provenance')).toBeVisible();
}

async function selectDataset(page, datasetId) {
  await page.getByRole('button', { name: 'Chọn bộ dữ liệu (dataset)' }).click();
  await page.getByRole('option', { name: new RegExp(datasetId) }).click();
}

async function openOptimizePage(page) {
  await page.getByRole('button', { name: 'Tối ưu phân bổ', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Chạy tối ưu' })).toBeVisible();
}

test('UCI observed dataset displays provenance and runs optimally', async ({ page }) => {
  await page.goto('/');
  await waitForAppReady(page);
  await selectDataset(page, 'real_online_retail_observed');
  await expect(page.getByTestId('dataset-provenance')).toContainText('UCI Online Retail');
  await expect(page.getByTestId('dataset-provenance')).toContainText('CC BY 4.0');
  await expect(page.getByTestId('dataset-provenance')).toContainText('Real-world observed');

  await openOptimizePage(page);
  await page.getByRole('button', { name: 'Chạy tối ưu' }).click();
  await expect(page.getByText('Tối ưu (Optimal)').first()).toBeVisible();
  await expect(page.getByText('112/112').first()).toBeVisible();
});

test('Olist derived dataset runs compare and renders BRL costs', async ({ page }) => {
  await page.goto('/');
  await waitForAppReady(page);
  await selectDataset(page, 'real_olist_derived');
  await expect(page.getByTestId('dataset-provenance')).toContainText(
    'Brazilian E-Commerce Public Dataset by Olist'
  );
  await expect(page.getByTestId('dataset-provenance')).toContainText('CC BY-NC-SA 4.0');
  await expect(page.getByTestId('dataset-provenance')).toContainText('Real-world-derived');

  await openOptimizePage(page);
  await page.getByRole('button', { name: 'Chạy tối ưu' }).click();
  await expect(page.getByText('Tối ưu (Optimal)').first()).toBeVisible();
  await expect(page.getByText(/2\.371,20 R\$/).first()).toBeVisible();
  await expect(page.getByText('Không tìm thấy lời giải').first()).toBeVisible();
  await expect(page.getByText('120/120').first()).toBeVisible();

  await page.getByRole('button', { name: 'Lịch sử', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Lịch sử thí nghiệm' })).toBeVisible();
  await expect(page.getByText(/2\.371,20 R\$/).first()).toBeVisible();
});

test('controlled infeasible real-world scenario reports INFEASIBLE', async ({ page }) => {
  await page.goto('/');
  await waitForAppReady(page);
  await selectDataset(page, 'real_olist_infeasible');
  await expect(page.getByTestId('dataset-provenance')).toContainText(
    'Brazilian E-Commerce Public Dataset by Olist'
  );
  await openOptimizePage(page);
  await page.getByRole('button', { name: 'Chạy tối ưu' }).click();
  await expect(page.getByText('Vô nghiệm (Infeasible)').first()).toBeVisible();
});

test('real-world dataset provenance persists in history page', async ({ page }) => {
  await page.goto('/');
  await waitForAppReady(page);
  await selectDataset(page, 'real_online_retail_observed');
  await openOptimizePage(page);
  await page.getByRole('button', { name: 'Chạy tối ưu' }).click();
  await expect(page.getByText('Tối ưu (Optimal)').first()).toBeVisible();

  await page.getByRole('button', { name: 'Lịch sử', exact: true }).click();
  await expect(page.getByText('real_online_retail_observed').first()).toBeVisible();
});
