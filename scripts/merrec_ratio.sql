-- MerRec (Mercari US, 2023, CC BY-NC 4.0)으로 "상태별 가격 비율"을 교차 확인한다.
-- 실행: duckdb -c ".read scripts/merrec_ratio.sql"
-- 원본 parquet은 data/external/merrec/ 에 두고 GitHub에 올리지 않는다. 결과 비율표만 docs/에 남긴다.
-- 출처 표기: MerRec, Mercari Inc. (2023), CC BY-NC 4.0 — 비상업 용도로만 사용
--
-- 상태 매핑(가정): Like new ≈ S / Good ≈ A(기준 1.0) / Fair ≈ B / Poor ≈ C

-- 1) 구매 완료(buy_comp)된 의류만, 상품당 1건
CREATE OR REPLACE TABLE buys AS
SELECT DISTINCT ON (item_id)
  item_id, price, lower(trim(item_condition_name)) AS cond,
  c0_name, c1_name, c2_name, brand_name
FROM read_parquet('data/external/merrec/*.parquet')
WHERE event_id = 'buy_comp'
  AND price > 0
  AND brand_name IS NOT NULL
  AND c0_name IN ('Women', 'Men');

-- 2) 세컨룩 카테고리 그룹으로 분류 (신발 제외)
CREATE OR REPLACE TABLE buys2 AS
SELECT *,
  CASE
    WHEN regexp_matches(lower(concat_ws(' ', c1_name, c2_name)), 'shoe|sneaker|boot|sandal') THEN NULL
    WHEN regexp_matches(lower(concat_ws(' ', c1_name, c2_name)), 'jean|denim|overall') THEN '데님'
    WHEN regexp_matches(lower(concat_ws(' ', c1_name, c2_name)), 'coat|jacket') THEN '아우터'
    WHEN regexp_matches(lower(concat_ws(' ', c1_name, c2_name)), 'sweat|hoodie') THEN '후드·스웨트'
    WHEN regexp_matches(lower(concat_ws(' ', c1_name, c2_name)), 'top|shirt|tee') THEN '상의'
    WHEN regexp_matches(lower(concat_ws(' ', c1_name, c2_name)), 'bag|backpack|purse') THEN '가방'
    ELSE '기타 의류'
  END AS grp
FROM buys;

SELECT '구매 완료 의류' AS "구분", count(*) AS "건수" FROM buys2 WHERE grp IS NOT NULL
UNION ALL
SELECT '상태: ' || cond, count(*) FROM buys2 WHERE grp IS NOT NULL GROUP BY cond
ORDER BY 2 DESC;

-- 3) 같은 (그룹, 브랜드, 세부 카테고리) 안에서 상태별 중앙값 ÷ Good 중앙값 → 그룹별 중앙값
CREATE OR REPLACE TABLE ratio AS
WITH g AS (
  SELECT grp, brand_name, c2_name, cond, median(price) AS m, count(*) AS n
  FROM buys2 WHERE grp IS NOT NULL
  GROUP BY ALL
),
base AS (
  SELECT grp, brand_name, c2_name, m AS m_good FROM g WHERE cond = 'good' AND n >= 5
),
r AS (
  SELECT g.grp, g.cond, g.m / base.m_good AS ratio
  FROM g JOIN base USING (grp, brand_name, c2_name)
  WHERE g.n >= 5
)
SELECT
  grp AS "그룹",
  round(median(ratio) FILTER (WHERE cond = 'like new'), 2) AS S_like_new,
  1.00 AS A_good,
  round(median(ratio) FILTER (WHERE cond = 'fair'), 2) AS B_fair,
  round(median(ratio) FILTER (WHERE cond = 'poor'), 2) AS C_poor,
  count(*) FILTER (WHERE cond = 'good') AS "비교묶음수",
  count(*) FILTER (WHERE cond = 'fair') AS "fair_묶음",
  count(*) FILTER (WHERE cond = 'poor') AS "poor_묶음"
FROM r
GROUP BY grp
ORDER BY grp;

SELECT * FROM ratio;
COPY ratio TO 'docs/merrec_condition_ratio.csv' (HEADER);
