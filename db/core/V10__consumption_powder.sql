-- 재고 소비 분석 3차: 파우더를 시럽과 분리 (단위 kg, 종류도 다름)
ALTER TABLE catalog.category DROP CONSTRAINT IF EXISTS category_consumption_group_check;
ALTER TABLE catalog.category ADD CONSTRAINT category_consumption_group_check CHECK (consumption_group IN ('BEAN','BAKERY','MILK','SYRUP','POWDER'));
UPDATE catalog.category SET name = '시럽·소스' WHERE code = 'SYRUP' AND name = '시럽·소스·파우더';
INSERT INTO catalog.category (code, name, division_code, is_asset, sort_order, sku_prefix, consumption_group)
VALUES ('POWDER', '파우더', 'BEVERAGE', FALSE, 35, 'PW', 'POWDER')
ON CONFLICT (code) DO UPDATE SET consumption_group = 'POWDER';
-- 기존 시럽 분류 중 파우더·분말 품목은 새 분류로 (품목 코드는 그대로)
UPDATE catalog.item SET category_id = (SELECT id FROM catalog.category WHERE code = 'POWDER')
 WHERE category_id = (SELECT id FROM catalog.category WHERE code = 'SYRUP')
   AND (name ~* '(파우더|분말|powder)');
