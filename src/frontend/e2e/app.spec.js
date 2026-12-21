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
  await expect(page.getByRole('heading', { name: 'Tối ưu phân bổ', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chạy tối ưu' })).toBeVisible();
}

test('app startup renders dashboard with synthetic provenance', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/LogiMind/);
  await waitForAppReady(page);
  await expect(page.getByTestId('dataset-provenance')).toContainText(
    'Synthetic repository fixture'
  );
  await expect(page.getByTestId('dataset-provenance')).toContainText('MIT License');
  await expect(page.getByRole('button', { name: 'Chọn bộ dữ liệu (dataset)' })).toContainText(
    'sample-medium'
  );
});

test('dataset selector exposes synthetic and real-world datasets', async ({ page }) => {
  await page.goto('/');
  await waitForAppReady(page);
  await page.getByRole('button', { name: 'Chọn bộ dữ liệu (dataset)' }).click();
  const options = page.getByRole('option');
  await expect(options).toHaveCount(18);
  const text = await options.allTextContents();
  expect(text.join(' ')).toContain('real_online_retail_observed');
  expect(text.join(' ')).toContain('real_olist_derived');
  expect(text.join(' ')).toContain('sample-small');
  await expect(page.getByRole('option', { name: /real_olist_derived/ })).toContainText(
    'Dữ liệu thực-derived'
  );
});

test('synthetic sample-medium compare runs Baseline and MILP in the UI', async ({ page }) => {
  await page.goto('/');
  await waitForAppReady(page);
  await openOptimizePage(page);
  await page.getByRole('button', { name: 'Chạy tối ưu' }).click();

  await expect(page.getByText('Tối ưu (Optimal)').first()).toBeVisible();
  await expect(page.getByText(/172,14 ₫/).first()).toBeVisible();
  await expect(page.getByText('20/20').first()).toBeVisible();
});

test('infeasible dataset shows INFEASIBLE status for MILP compare', async ({ page }) => {
  await page.goto('/');
  await waitForAppReady(page);
  await selectDataset(page, 'sample-infeasible');
  await expect(page.getByTestId('dataset-provenance')).toContainText(
    'Synthetic repository fixture'
  );
  await openOptimizePage(page);
  await page.getByRole('button', { name: 'Chạy tối ưu' }).click();

  await expect(page.getByText('Vô nghiệm (Infeasible)').first()).toBeVisible();
  await expect(page.getByText('Không tìm thấy lời giải').first()).toBeVisible();
});

test('history persists runs from SQLite after reload', async ({ page }) => {
  await page.goto('/');
  await waitForAppReady(page);
  await openOptimizePage(page);
  await page.getByRole('button', { name: 'Chạy tối ưu' }).click();
  await expect(page.getByText('Tối ưu (Optimal)').first()).toBeVisible();

  await page.getByRole('button', { name: 'Lịch sử', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Lịch sử thí nghiệm' })).toBeVisible();
  await expect(page.getByText('sample-medium').first()).toBeVisible();
  await expect(page.locator('td', { hasText: /^MILP$/ }).first()).toBeVisible();

  await page.reload();
  await waitForAppReady(page);
  await page.getByRole('button', { name: 'Lịch sử', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Lịch sử thí nghiệm' })).toBeVisible();
  await expect(page.getByText('sample-medium').first()).toBeVisible();
});

test('what-if simulation runs through the Python backend', async ({ page }) => {
  await page.goto('/');
  await waitForAppReady(page);
  await selectDataset(page, 'sample-small');
  await openOptimizePage(page);
  await page.getByRole('tab', { name: 'Mô phỏng What-If' }).click();
  await expect(page.getByRole('button', { name: 'Chạy mô phỏng' })).toBeVisible();
  await page.getByRole('button', { name: 'Chạy mô phỏng' }).click();
  await expect(
    page.getByRole('heading', { name: 'So sánh tải kho trước và sau mô phỏng' })
  ).toBeVisible();
});

test('benchmark suite runs across all 18 datasets', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await waitForAppReady(page);
  await page.getByRole('button', { name: 'Báo cáo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Báo cáo', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Chạy toàn bộ 18 datasets' }).click();
  await expect(page.getByRole('button', { name: 'CSV Suite' })).toBeVisible({
    timeout: 45_000,
  });
  await expect(page.getByText(/1\.602,75 £/).first()).toBeVisible();
  await expect(page.getByText(/2\.936,19 R\$/).first()).toBeVisible();
});
