import { hashPassword } from './auth.ts';
import { withTransaction } from './db.ts';

export async function seedDatabaseIfEmpty(): Promise<void> {
  await withTransaction(async (tx) => {
    const existingCatCount = await tx.queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM categories');
    const existingProdCount = await tx.queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM products');
    const existingUserCount = await tx.queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM users');

    // Never recreate or overwrite existing production/catalog data
    if (
      (existingCatCount?.c ?? 0) > 0 ||
      (existingProdCount?.c ?? 0) > 0 ||
      (existingUserCount?.c ?? 0) > 0
    ) {
      return;
    }

    const now = Date.now();

    const categoriesData = [
      ['cat_mobiles', 'Mobiles & Electronics', 'mobiles-electronics', 'Flagship smartphones, audio hardware, wearables, and imaging gear.', ['Smartphones', 'Audio & Headphones', 'Smartwatches', 'Cameras & Accessories'], ['RAM', 'Storage', 'Display', 'Battery'], 1],
      ['cat_computers', 'Computers & Laptops', 'computers-laptops', 'Ultrabooks, workstation laptops, monitors, and precision peripherals.', ['Ultrabooks', 'Gaming Laptops', 'Monitors', 'Mechanical Keyboards'], ['Processor', 'Memory', 'SSD Capacity', 'Screen Size'], 2],
      ['cat_fashion', 'Fashion', 'fashion', 'Contemporary footwear, luggage, eyewear, and everyday carry.', ['Sneakers & Footwear', 'Watches', 'Backpacks & Travel', 'Sunglasses'], ['Material', 'Fit', 'Season', 'Care'], 3],
      ['cat_mens', "Men's Clothing", 'mens-clothing', 'Tailored shirts, technical outerwear, denim, and essentials.', ['Outerwear', 'Casual Shirts', 'Denim & Chinos', 'Activewear'], ['Fabric', 'Fit Type', 'Collar', 'Wash Care'], 4],
      ['cat_womens', "Women's Clothing", 'womens-clothing', 'Modern silhouettes, knitwear, ethnic fusion, and workwear.', ['Dresses & Co-ords', 'Knitwear', 'Ethnic Wear', 'Workwear'], ['Fabric', 'Silhouette', 'Occasion', 'Care'], 5],
      ['cat_home', 'Home & Furniture', 'home-furniture', 'Architectural seating, lighting, bedding, and workspace desks.', ['Living Room Chairs', 'Lighting', 'Study Desks', 'Bedding & Linen'], ['Material', 'Dimensions', 'Finish', 'Assembly'], 6],
      ['cat_kitchen', 'Kitchen Appliances', 'kitchen-appliances', 'Espresso brewers, precision blenders, air fryers, and cookware.', ['Coffee & Espresso', 'Air Fryers', 'Cookware', 'Blenders'], ['Wattage', 'Capacity', 'Body Material', 'Warranty'], 7],
      ['cat_beauty', 'Beauty & Personal Care', 'beauty-personal-care', 'Clinical skincare serums, botanical grooming, and hair care.', ['Skincare Serums', 'Grooming Kits', 'Fragrances', 'Sunscreen'], ['Skin Type', 'Key Actives', 'Volume', 'Formulation'], 8],
      ['cat_books', 'Books & Education', 'books-education', 'Systems architecture, design manuals, fiction, and study kits.', ['Technology & Design', 'Business & Strategy', 'Literature', 'Study Kits'], ['Format', 'Pages', 'Language', 'Publisher'], 9],
      ['cat_sports', 'Sports & Fitness', 'sports-fitness', 'Adjustable weights, running gear, yoga mats, and recovery tools.', ['Strength Training', 'Running & Cardio', 'Yoga & Mobility', 'Hydration'], ['Weight', 'Material', 'Grip', 'Usage'], 10],
      ['cat_toys', 'Toys & Baby Products', 'toys-baby-products', 'Montessori wooden blocks, STEM kits, and ergonomic baby gear.', ['STEM & Robotics', 'Wooden Toys', 'Baby Care', 'Strollers'], ['Age Group', 'Safety Standard', 'Material', 'Pieces'], 11],
      ['cat_grocery', 'Grocery', 'grocery', 'Single-origin coffee beans, cold-pressed oils, and pantry staples.', ['Artisanal Coffee & Tea', 'Pantry Staples', 'Healthy Snacks', 'Spices'], ['Origin', 'Net Weight', 'Shelf Life', 'Certification'], 12],
      ['cat_auto', 'Automotive Accessories', 'automotive-accessories', '4K dashcams, portable tire inflators, and cabin care kits.', ['Dashcams & Tech', 'Tire Care', 'Interior Detailing', 'Car Chargers'], ['Compatibility', 'Power Input', 'Resolution', 'Warranty'], 13],
    ] as const;

    for (const row of categoriesData) {
      await tx.execute(
        `INSERT INTO categories (id, name, slug, description, subcategories_json, attributes_json, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [row[0], row[1], row[2], row[3], JSON.stringify(row[4]), JSON.stringify(row[5]), row[6]]
      );
    }

    const brandsData = [
      ['br_aether', 'Aether', 'aether', 'Precision Titanium Mobile & Compute', 1],
      ['br_lumina', 'LuminaAudio', 'lumina-audio', 'Studio-Grade Acoustic Engineering', 1],
      ['br_kinetix', 'Kinetix', 'kinetix', 'Performance Footwear & Training Gear', 1],
      ['br_verve', 'VerveHome', 'verve-home', 'Architectural Home & Kitchen Objects', 1],
      ['br_nordic', 'NordicCraft', 'nordic-craft', 'Functional Tailoring & Timber Furniture', 1],
      ['br_botanica', 'BotanicaLab', 'botanica-lab', 'Dermatologist-Tested Botanical Care', 0],
      ['br_folio', 'FolioPress', 'folio-press', 'Curated Print & Technical Editions', 0],
      ['br_veloce', 'VeloceAuto', 'veloce-auto', 'Smart Mobility & Cabin Hardware', 0],
      ['br_harvest', 'PureHarvest', 'pure-harvest', 'Single-Estate Pantry & Roasters', 0],
    ] as const;

    for (const b of brandsData) {
      await tx.execute(
        `INSERT INTO brands (id, name, slug, tagline, featured)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [b[0], b[1], b[2], b[3], b[4]]
      );
    }

    // Sample customer + sample sellers (clearly marked demo accounts; NO hardcoded admin account)
    const demoPassHash = hashPassword('ClickKartDemo#2026');
    const demoUsers = [
      ['usr_demo_customer', 'Aarav Mehta', 'customer@clickkart.demo', demoPassHash, 'customer', 1, 'email', '+91 98201 44510', now],
      ['usr_seller_1', 'Rohan Kapoor', 'seller.tech@clickkart.demo', demoPassHash, 'seller', 1, 'email', '+91 98112 77320', now],
      ['usr_seller_2', 'Ananya Iyer', 'seller.living@clickkart.demo', demoPassHash, 'seller', 1, 'email', '+91 98450 21908', now],
      ['usr_seller_pending', 'Kabir Verma', 'seller.pending@clickkart.demo', demoPassHash, 'seller', 1, 'email', '+91 97654 11223', now],
    ] as const;

    for (const u of demoUsers) {
      await tx.execute(
        `INSERT INTO users (id, name, email, password_hash, role, email_verified, auth_provider, phone, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [...u]
      );
    }

    const demoSellers = [
      ['sel_techvault', 'usr_seller_1', 'TechVault Authorized', 'techvault-authorized', 'Authorized distributor for Aether, LuminaAudio, and VeloceAuto electronics.', '27AABCT1234E1Z5', 'approved', 8.0, 4.8, 1245000, now],
      ['sel_nordicliving', 'usr_seller_2', 'Studio Living & Co.', 'studio-living-co', 'Curated kitchen appliances, furniture, fashion, books, and botanical essentials.', '29AABCS9876K1Z2', 'approved', 10.0, 4.7, 864000, now],
      ['sel_pendinggear', 'usr_seller_pending', 'Apex Outdoors Hub', 'apex-outdoors-hub', 'Independent outdoor equipment and activewear merchant awaiting verification.', '07AABCA4412M1Z9', 'pending', 10.0, 4.5, 0, now],
    ] as const;

    for (const s of demoSellers) {
      await tx.execute(
        `INSERT INTO sellers (id, user_id, store_name, slug, description, gstin, status, commission_rate, rating, total_sales, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO NOTHING`,
        [...s]
      );
    }

    const bannersData = [
      [
        'ban_1',
        'Precision Hardware & Everyday Objects',
        'Curated flagship electronics, studio audio, and architectural home appliances with verified seller warranty.',
        'Explore Flagship Deals',
        'cat_mobiles',
        '/src/assets/images/hero_marketplace_showcase_1797254089863.jpg',
        1,
        1,
      ],
      [
        'ban_2',
        'Pro-Grade Computing & Studio Sound',
        'Save up to 24% on anodized aluminum ultrabooks and active noise-cancelling headphones.',
        'Shop Computers',
        'cat_computers',
        '/src/assets/images/product_ultrabook_laptop_1797254091353.jpg',
        1,
        2,
      ],
      [
        'ban_3',
        'Morning Rituals & Performance Gear',
        'Brushed steel espresso brewers and lightweight carbon-plate running footwear.',
        'Shop Kitchen & Sport',
        'cat_kitchen',
        '/src/assets/images/product_espresso_machine_1797254091176.jpg',
        1,
        3,
      ],
    ] as const;

    for (const ban of bannersData) {
      await tx.execute(
        `INSERT INTO banners (id, title, subtitle, cta_text, target_category, image_url, active, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [...ban]
      );
    }

    const productsSeed = [
      {
        id: 'prod_titan_pro',
        sellerId: 'sel_techvault',
        categoryId: 'cat_mobiles',
        subcategory: 'Smartphones',
        brandId: 'br_aether',
        name: 'Aether Titan X1 Pro 5G (256 GB)',
        slug: 'aether-titan-x1-pro-5g',
        description: 'Aerospace-grade brushed titanium smartphone with a 120Hz LTPO OLED display, 50MP triple optical stabilization array, and all-day 5,000 mAh silicon-carbon battery.',
        originalPrice: 89999,
        discountedPrice: 74999,
        stock: 34,
        rating: 4.8,
        reviewCount: 2,
        images: ['/src/assets/images/product_flagship_phone_1797254089911.jpg', 'svg:phone-display', 'svg:phone-camera'],
        specs: { Display: '6.7-inch 120Hz LTPO OLED', Processor: 'Aether Silicon M4 Octa-Core', Memory: '12 GB LPDDR5X', Storage: '256 GB UFS 4.0', Battery: '5000 mAh · 65W Fast Charge' },
        colors: ['Natural Titanium', 'Obsidian Slate', 'Deep Cobalt'],
        sizes: ['256 GB', '512 GB'],
        deliveryInfo: 'Free Express Delivery by Tomorrow · Open-Box Inspection',
        returnPolicy: '7-Day Service Center Replacement & 1-Year Brand Warranty',
        tags: ['5G Flagship', 'Titanium Body'],
        isDeal: 1,
        isTrending: 1,
        isNew: 1,
        salesCount: 412,
      },
      {
        id: 'prod_lumina_anc',
        sellerId: 'sel_techvault',
        categoryId: 'cat_mobiles',
        subcategory: 'Audio & Headphones',
        brandId: 'br_lumina',
        name: 'Lumina Studio ANC Over-Ear Headphones',
        slug: 'lumina-studio-anc-headphones',
        description: 'Reference-grade 45mm beryllium drivers paired with adaptive hybrid noise cancellation, brushed steel hinges, and 48 hours of lossless USB-C or Bluetooth 5.4 playback.',
        originalPrice: 29990,
        discountedPrice: 21990,
        stock: 48,
        rating: 4.7,
        reviewCount: 1,
        images: ['/src/assets/images/product_wireless_headphones_1797254090895.jpg', 'svg:headphones-side', 'svg:headphones-case'],
        specs: { Drivers: '45mm Dynamic Beryllium', Connectivity: 'Bluetooth 5.4 + USB-C Lossless', Battery: '48 Hours ANC On', Weight: '268 g', Microphones: '6-Mic Beamforming Array' },
        colors: ['Matte Charcoal', 'Warm Silver'],
        sizes: ['One Size'],
        deliveryInfo: 'Free Delivery in 1–2 Business Days',
        returnPolicy: '10-Day Hassle-Free Returns & 2-Year Audio Warranty',
        tags: ['Lossless Audio', 'Bestseller'],
        isDeal: 1,
        isTrending: 1,
        isNew: 0,
        salesCount: 685,
      },
      {
        id: 'prod_aether_book',
        sellerId: 'sel_techvault',
        categoryId: 'cat_computers',
        subcategory: 'Ultrabooks',
        brandId: 'br_aether',
        name: 'AetherBook Air 14 M4 Ultrabook (16GB / 512GB)',
        slug: 'aetherbook-air-14-m4',
        description: 'Precision-milled anodized aluminum chassis measuring 11.4mm thin. Driven by a silent fanless workstation chip with a 2.8K anti-reflective display and 18-hour endurance.',
        originalPrice: 114900,
        discountedPrice: 96900,
        stock: 19,
        rating: 4.9,
        reviewCount: 1,
        images: ['/src/assets/images/product_ultrabook_laptop_1797254091353.jpg', 'svg:laptop-ports', 'svg:laptop-keyboard'],
        specs: { Processor: 'Aether M4 10-Core CPU', Memory: '16 GB Unified RAM', Storage: '512 GB NVMe Gen4 SSD', Display: '14.2" 2880x1800 120Hz', Weight: '1.24 kg' },
        colors: ['Space Gray', 'Anodized Silver'],
        sizes: ['16GB / 512GB', '24GB / 1TB'],
        deliveryInfo: 'Insured Priority Delivery in 2 Days',
        returnPolicy: '7-Day Replacement Policy & 1-Year On-Site Warranty',
        tags: ['Creator Pick', 'Featherweight'],
        isDeal: 1,
        isTrending: 1,
        isNew: 1,
        salesCount: 290,
      },
      {
        id: 'prod_kinetix_runner',
        sellerId: 'sel_nordicliving',
        categoryId: 'cat_fashion',
        subcategory: 'Sneakers & Footwear',
        brandId: 'br_kinetix',
        name: 'Kinetix Stride Pro Dual-Density Sneakers',
        slug: 'kinetix-stride-pro-sneakers',
        description: 'Engineered mono-mesh upper with nitrogen-infused midsole foam and high-abrasion cobalt heel stabilizer designed for marathon road tempo and all-day urban walking.',
        originalPrice: 8999,
        discountedPrice: 5999,
        stock: 65,
        rating: 4.6,
        reviewCount: 1,
        images: ['/src/assets/images/product_running_sneakers_1797254089607.jpg', 'svg:sneaker-sole', 'svg:sneaker-profile'],
        specs: { Upper: 'Breathable Engineered Knit', Midsole: 'Dual-Density Nitrogen Foam', Drop: '8mm Heel-to-Toe', Weight: '238g (UK 9)', Outsole: 'High-Traction Carbon Rubber' },
        colors: ['Chalk / Cobalt Blue', 'Slate / Amber'],
        sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'],
        deliveryInfo: 'Free Delivery · Easy Size Exchange',
        returnPolicy: '14-Day Free Size Exchange & Return',
        tags: ['Trending Footwear'],
        isDeal: 1,
        isTrending: 1,
        isNew: 0,
        salesCount: 530,
      },
      {
        id: 'prod_verve_espresso',
        sellerId: 'sel_nordicliving',
        categoryId: 'cat_kitchen',
        subcategory: 'Coffee & Espresso',
        brandId: 'br_verve',
        name: 'VerveHome Barista Stovetop & Induction Brewer',
        slug: 'vervehome-barista-brewer',
        description: 'Heavy-gauge 304 brushed stainless steel espresso pot fitted with an ergonomic solid walnut handle and precision pressure valve for rich crema on gas or induction.',
        originalPrice: 5499,
        discountedPrice: 3899,
        stock: 42,
        rating: 4.8,
        reviewCount: 1,
        images: ['/src/assets/images/product_espresso_machine_1797254091176.jpg', 'svg:brewer-cutaway', 'svg:brewer-walnut'],
        specs: { Capacity: '300 ml (6 Espresso Cups)', Body: 'Food-Grade 304 Stainless Steel', Handle: 'Oiled American Walnut', Compatibility: 'Induction, Gas, Electric', Warranty: '5-Year Mechanical Warranty' },
        colors: ['Brushed Steel / Walnut'],
        sizes: ['300 ml', '450 ml'],
        deliveryInfo: 'Free Delivery in 2–3 Days',
        returnPolicy: '10-Day Returnable · 5-Year Warranty',
        tags: ['Chef Recommended'],
        isDeal: 1,
        isTrending: 0,
        isNew: 1,
        salesCount: 318,
      },
      {
        id: 'prod_nordic_jacket',
        sellerId: 'sel_nordicliving',
        categoryId: 'cat_mens',
        subcategory: 'Outerwear',
        brandId: 'br_nordic',
        name: 'NordicCraft Weatherproof Field Overshirt',
        slug: 'nordiccraft-field-overshirt',
        description: '320 GSM organic brushed twill cotton with PFC-free water-repellent treatment, concealed chest utility pockets, and corozo nut buttons.',
        originalPrice: 4499,
        discountedPrice: 2999,
        stock: 54,
        rating: 4.5,
        reviewCount: 0,
        images: ['svg:mens-jacket', 'svg:mens-fabric', 'svg:mens-collar'],
        specs: { Fabric: '100% Organic Cotton Twill (320 GSM)', Fit: 'Relaxed Tailored', Closure: 'Natural Corozo Buttons', Care: 'Machine Wash Cold' },
        colors: ['Navy Slate', 'Olive Moss', 'Sandstone'],
        sizes: ['S', 'M', 'L', 'XL'],
        deliveryInfo: 'Free Delivery in 2–3 Days',
        returnPolicy: '14-Day Easy Return & Exchange',
        tags: ['Organic Cotton'],
        isDeal: 0,
        isTrending: 1,
        isNew: 1,
        salesCount: 215,
      },
      {
        id: 'prod_nordic_dress',
        sellerId: 'sel_nordicliving',
        categoryId: 'cat_womens',
        subcategory: 'Workwear',
        brandId: 'br_nordic',
        name: 'NordicCraft Pleated Linen Midi Dress',
        slug: 'nordiccraft-pleated-linen-dress',
        description: 'Breathable European flax linen dress tailored with knife-pleated waist panels, hidden side pockets, and a clean architectural square neckline.',
        originalPrice: 4999,
        discountedPrice: 3499,
        stock: 38,
        rating: 4.7,
        reviewCount: 0,
        images: ['svg:womens-dress', 'svg:womens-linen', 'svg:womens-silhouette'],
        specs: { Fabric: '100% European Flax Linen', Silhouette: 'A-Line Midi', Lining: 'Breathable Cotton Voile', Care: 'Gentle Wash' },
        colors: ['Cobalt Ink', 'Warm Ivory', 'Terracotta Clay'],
        sizes: ['XS', 'S', 'M', 'L', 'XL'],
        deliveryInfo: 'Free Delivery in 2–3 Days',
        returnPolicy: '14-Day Easy Return & Exchange',
        tags: ['Pure Linen'],
        isDeal: 1,
        isTrending: 1,
        isNew: 1,
        salesCount: 274,
      },
      {
        id: 'prod_nordic_chair',
        sellerId: 'sel_nordicliving',
        categoryId: 'cat_home',
        subcategory: 'Living Room Chairs',
        brandId: 'br_nordic',
        name: 'NordicCraft Solid Oak Lounge Armchair',
        slug: 'nordiccraft-oak-lounge-chair',
        description: 'Kiln-dried European white oak frame joined with traditional mortise-and-tenon joinery and upholstered in stain-resistant bouclé wool.',
        originalPrice: 28999,
        discountedPrice: 22499,
        stock: 11,
        rating: 4.8,
        reviewCount: 0,
        images: ['svg:furniture-chair', 'svg:furniture-wood', 'svg:furniture-dims'],
        specs: { Frame: 'Kiln-Dried White Oak', Upholstery: 'Performance Bouclé', Dimensions: '74 x 78 x 76 cm', Assembly: 'Arrives Pre-Assembled' },
        colors: ['Natural Oak / Oatmeal', 'Smoked Oak / Charcoal'],
        sizes: ['Standard'],
        deliveryInfo: 'Scheduled White-Glove Delivery in 4–5 Days',
        returnPolicy: '10-Day Inspection & 3-Year Structural Warranty',
        tags: ['Solid Timber'],
        isDeal: 0,
        isTrending: 0,
        isNew: 1,
        salesCount: 84,
      },
      {
        id: 'prod_botanica_serum',
        sellerId: 'sel_nordicliving',
        categoryId: 'cat_beauty',
        subcategory: 'Skincare Serums',
        brandId: 'br_botanica',
        name: 'BotanicaLab 15% Vitamin C + Ferulic Barrier Serum',
        slug: 'botanicalab-vit-c-serum',
        description: 'Stabilized L-Ascorbic Acid paired with ferulic acid and hyaluronic complex in UV-shielded amber glass for visible radiance and antioxidant protection.',
        originalPrice: 1899,
        discountedPrice: 1399,
        stock: 110,
        rating: 4.7,
        reviewCount: 0,
        images: ['svg:beauty-serum', 'svg:beauty-dropper', 'svg:beauty-actives'],
        specs: { Volume: '30 ml Amber Glass', Actives: '15% L-Ascorbic + 0.5% Ferulic', SkinType: 'All Skin Types', Formulation: 'Fragrance-Free · Dermatologist Tested' },
        colors: ['30 ml Bottle'],
        sizes: ['30 ml', '50 ml'],
        deliveryInfo: 'Next-Day Delivery Available',
        returnPolicy: 'Non-Returnable (Sealed Hygiene Item) · Damaged Replacement',
        tags: ['Clinical Grade'],
        isDeal: 1,
        isTrending: 1,
        isNew: 0,
        salesCount: 790,
      },
      {
        id: 'prod_folio_systems',
        sellerId: 'sel_nordicliving',
        categoryId: 'cat_books',
        subcategory: 'Technology & Design',
        brandId: 'br_folio',
        name: 'Designing Distributed Commerce Systems (Hardcover)',
        slug: 'designing-distributed-commerce-systems',
        description: 'Comprehensive 540-page architectural reference covering marketplace ledgers, real-time inventory locking, search indexing, and resilient payment pipelines.',
        originalPrice: 2499,
        discountedPrice: 1799,
        stock: 76,
        rating: 4.9,
        reviewCount: 0,
        images: ['svg:book-hardcover', 'svg:book-spread', 'svg:book-spine'],
        specs: { Format: 'Clothbound Hardcover', Pages: '540 Pages (Archival 110 GSM)', Language: 'English', Publisher: 'FolioPress Technical' },
        colors: ['Cobalt Cloth'],
        sizes: ['Hardcover'],
        deliveryInfo: 'Free Delivery in 2 Days',
        returnPolicy: '7-Day Replacement for Print Defects',
        tags: ['Top Rated Book'],
        isDeal: 0,
        isTrending: 0,
        isNew: 1,
        salesCount: 342,
      },
      {
        id: 'prod_kinetix_kettlebell',
        sellerId: 'sel_nordicliving',
        categoryId: 'cat_sports',
        subcategory: 'Strength Training',
        brandId: 'br_kinetix',
        name: 'Kinetix Adjustable Cast-Iron Kettlebell (4–18 kg)',
        slug: 'kinetix-adjustable-kettlebell',
        description: 'Space-saving machined cast-iron kettlebell with 7 quick-lock incremental weight plates and powder-coated wide competition handle.',
        originalPrice: 9499,
        discountedPrice: 6999,
        stock: 22,
        rating: 4.7,
        reviewCount: 0,
        images: ['svg:sports-kettlebell', 'svg:sports-plates', 'svg:sports-grip'],
        specs: { WeightRange: '4 kg to 18 kg (7 Steps)', Material: 'Precision Cast Iron', HandleDiameter: '35 mm Matte Coat', Warranty: '5-Year Structural Warranty' },
        colors: ['Matte Obsidian'],
        sizes: ['4–18 kg'],
        deliveryInfo: 'Free Heavy-Item Delivery in 3–4 Days',
        returnPolicy: '10-Day Returnable',
        tags: ['Home Gym Essential'],
        isDeal: 1,
        isTrending: 0,
        isNew: 0,
        salesCount: 164,
      },
      {
        id: 'prod_nordic_blocks',
        sellerId: 'sel_nordicliving',
        categoryId: 'cat_toys',
        subcategory: 'Wooden Toys',
        brandId: 'br_nordic',
        name: 'NordicCraft 64-Piece Beechwood Architecture Blocks',
        slug: 'nordiccraft-beechwood-blocks',
        description: 'Sustainably harvested FSC beechwood geometric building set finished with EN-71 certified non-toxic water-based pigments and canvas storage crate.',
        originalPrice: 2999,
        discountedPrice: 2199,
        stock: 45,
        rating: 4.8,
        reviewCount: 0,
        images: ['svg:toys-blocks', 'svg:toys-crate', 'svg:toys-shapes'],
        specs: { AgeGroup: '3+ Years', Pieces: '64 Solid Beechwood Shapes', Safety: 'EN-71 & ASTM F963 Certified', Packaging: 'Cotton Storage Bag Included' },
        colors: ['Primary Bauhaus'],
        sizes: ['64 Pieces'],
        deliveryInfo: 'Free Delivery in 2 Days',
        returnPolicy: '10-Day Easy Returns',
        tags: ['Montessori Certified'],
        isDeal: 0,
        isTrending: 0,
        isNew: 1,
        salesCount: 192,
      },
      {
        id: 'prod_harvest_coffee',
        sellerId: 'sel_nordicliving',
        categoryId: 'cat_grocery',
        subcategory: 'Artisanal Coffee & Tea',
        brandId: 'br_harvest',
        name: 'PureHarvest Chikmagalur Single-Estate Arabica (500g)',
        slug: 'pureharvest-chikmagalur-arabica',
        description: 'Shade-grown Grade-A whole beans roasted in small batches for notes of dark cacao, roasted hazelnut, and caramel sweetness. Packed with one-way aroma valve.',
        originalPrice: 950,
        discountedPrice: 749,
        stock: 140,
        rating: 4.8,
        reviewCount: 0,
        images: ['svg:grocery-coffee', 'svg:grocery-beans', 'svg:grocery-roast'],
        specs: { Origin: 'Chikmagalur, Karnataka (1,350m)', Roast: 'Medium-Dark Whole Bean', NetWeight: '500 g', ShelfLife: '6 Months from Roast Date' },
        colors: ['Whole Bean', 'Espresso Grind'],
        sizes: ['500 g', '1 kg'],
        deliveryInfo: 'Delivered Fresh in 24–48 Hours',
        returnPolicy: 'Freshness Guarantee Replacement',
        tags: ['Fresh Roast'],
        isDeal: 0,
        isTrending: 1,
        isNew: 0,
        salesCount: 920,
      },
      {
        id: 'prod_veloce_dashcam',
        sellerId: 'sel_techvault',
        categoryId: 'cat_auto',
        subcategory: 'Dashcams & Tech',
        brandId: 'br_veloce',
        name: 'VeloceAuto Dual-Channel 4K HDR Dashcam',
        slug: 'veloceauto-4k-dashcam',
        description: 'Sony STARVIS 2 night-vision sensor with front 4K + rear 1080p recording, supercapacitor thermal protection for Indian summers, and built-in GPS logger.',
        originalPrice: 14999,
        discountedPrice: 10999,
        stock: 27,
        rating: 4.7,
        reviewCount: 0,
        images: ['svg:auto-dashcam', 'svg:auto-sensor', 'svg:auto-mount'],
        specs: { Resolution: '4K UHD Front + 1080p Rear', Sensor: 'STARVIS 2 Low-Light CMOS', Power: 'Supercapacitor (Up to 70°C)', Storage: 'Supports up to 512GB microSD' },
        colors: ['Matte Black'],
        sizes: ['Front + Rear Kit'],
        deliveryInfo: 'Free Delivery in 2 Days',
        returnPolicy: '7-Day Replacement & 18-Month Warranty',
        tags: ['Night Vision Pro'],
        isDeal: 1,
        isTrending: 0,
        isNew: 1,
        salesCount: 248,
      },
      {
        id: 'prod_aether_monitor',
        sellerId: 'sel_techvault',
        categoryId: 'cat_computers',
        subcategory: 'Monitors',
        brandId: 'br_aether',
        name: 'AetherView 27" 4K USB-C Creator Monitor',
        slug: 'aetherview-27-4k-monitor',
        description: 'Factory-calibrated IPS Black panel covering 99% DCI-P3 with single-cable 90W USB-C power delivery, height-adjustable aluminum stand, and hardware KVM.',
        originalPrice: 44999,
        discountedPrice: 36999,
        stock: 14,
        rating: 4.8,
        reviewCount: 0,
        images: ['/src/assets/images/product_ultrabook_laptop_1797254091353.jpg', 'svg:laptop-ports', 'svg:laptop-keyboard'],
        specs: { Panel: '27" 4K IPS Black (2000:1)', ColorGamut: '99% DCI-P3 · Delta E < 1.5', PowerDelivery: '90W USB-C Hub', Ergonomics: 'Pivot, Tilt, Height Adjust' },
        colors: ['Space Silver'],
        sizes: ['27 Inch'],
        deliveryInfo: 'Insured Express Delivery in 2–3 Days',
        returnPolicy: '7-Day Dead-Pixel Replacement & 3-Year Warranty',
        tags: ['90W USB-C'],
        isDeal: 0,
        isTrending: 1,
        isNew: 0,
        salesCount: 156,
      },
      {
        id: 'prod_lumina_watch',
        sellerId: 'sel_techvault',
        categoryId: 'cat_mobiles',
        subcategory: 'Smartwatches',
        brandId: 'br_aether',
        name: 'Aether Watch Series 4 Titanium GPS',
        slug: 'aether-watch-series-4-titanium',
        description: 'Sapphire crystal AMOLED smartwatch with dual-frequency GPS, continuous HRV & SpO2 telemetry, 100m water resistance, and 7-day battery endurance.',
        originalPrice: 24999,
        discountedPrice: 18999,
        stock: 31,
        rating: 4.7,
        reviewCount: 0,
        images: ['/src/assets/images/hero_marketplace_showcase_1797254089863.jpg', 'svg:phone-display', 'svg:phone-camera'],
        specs: { Case: '44mm Brushed Titanium', Glass: 'Sapphire Crystal', Battery: 'Up to 7 Days', Sensors: 'Optical HR, SpO2, Dual-Band GPS' },
        colors: ['Titanium / Obsidian Band', 'Titanium / Cobalt Band'],
        sizes: ['44mm'],
        deliveryInfo: 'Free Next-Day Delivery',
        returnPolicy: '7-Day Replacement & 1-Year Warranty',
        tags: ['Sapphire Glass'],
        isDeal: 1,
        isTrending: 1,
        isNew: 1,
        salesCount: 365,
      },
    ];

    for (const p of productsSeed) {
      const discountPercent = Math.round(((p.originalPrice - p.discountedPrice) / p.originalPrice) * 100);
      await tx.execute(
        `INSERT INTO products (
          id, seller_id, category_id, subcategory, brand_id, name, slug, description,
          original_price, discounted_price, discount_percent, stock, rating, review_count,
          images_json, specs_json, colors_json, sizes_json, delivery_info, return_policy,
          tags_json, is_deal, is_trending, is_new, is_demo, sales_count, status, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28)
        ON CONFLICT (id) DO NOTHING`,
        [
          p.id,
          p.sellerId,
          p.categoryId,
          p.subcategory,
          p.brandId,
          p.name,
          p.slug,
          p.description,
          p.originalPrice,
          p.discountedPrice,
          discountPercent,
          p.stock,
          p.rating,
          p.reviewCount,
          JSON.stringify(p.images),
          JSON.stringify(p.specs),
          JSON.stringify(p.colors),
          JSON.stringify(p.sizes),
          p.deliveryInfo,
          p.returnPolicy,
          JSON.stringify(p.tags),
          p.isDeal,
          p.isTrending,
          p.isNew,
          1,
          p.salesCount,
          'active',
          now - Math.floor(Math.random() * 86400000 * 10),
        ]
      );
    }

    const couponsSeed = [
      ['cpn_welcome10', 'WELCOME10', 'percent', 10, 999, 2500, 1, now + 86400000 * 90],
      ['cpn_save500', 'SAVE500', 'flat', 500, 3999, 500, 1, now + 86400000 * 90],
      ['cpn_freeship', 'CLICK200', 'flat', 200, 1499, 200, 1, now + 86400000 * 90],
    ] as const;

    for (const c of couponsSeed) {
      await tx.execute(
        `INSERT INTO coupons (id, code, discount_type, discount_value, min_order, max_discount, active, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [...c]
      );
    }

    const reviewsSeed = [
      ['rev_1', 'prod_titan_pro', 'usr_demo_customer', 'Aarav Mehta', 5, 'Titanium build and camera clarity are unmatched', 'Upgraded after 3 years. Zero shutter lag in low light and easily lasts 1.5 days on a single charge.', 1, 'approved', now - 86400000 * 3],
      ['rev_2', 'prod_titan_pro', 'usr_seller_2', 'Ananya Iyer', 5, 'Clean OS and super fast delivery', 'Arrived next morning with open-box verification. Display brightness outdoors is crisp.', 1, 'approved', now - 86400000 * 2],
      ['rev_3', 'prod_lumina_anc', 'usr_demo_customer', 'Aarav Mehta', 5, 'Blocks cabin noise completely', 'Used these on a 6-hour flight. Comfortable clamping force and USB-C lossless mode sounds studio-grade.', 1, 'approved', now - 86400000 * 5],
      ['rev_4', 'prod_aether_book', 'usr_demo_customer', 'Aarav Mehta', 5, 'Silent powerhouse for compiling and design', 'Runs cool even under heavy Docker + browser workloads. Keyboard travel feels crisp.', 1, 'approved', now - 86400000 * 4],
      ['rev_5', 'prod_kinetix_runner', 'usr_demo_customer', 'Aarav Mehta', 4, 'Snappy energy return on 10K runs', 'True to UK sizing. Great forefoot bounce and stable heel counter.', 1, 'approved', now - 86400000 * 6],
      ['rev_6', 'prod_verve_espresso', 'usr_demo_customer', 'Aarav Mehta', 5, 'Heavy steel, zero plastic taste', 'Walnut handle stays cool on induction. Produces thick crema with medium-fine grind.', 1, 'approved', now - 86400000 * 1],
    ] as const;

    for (const rv of reviewsSeed) {
      await tx.execute(
        `INSERT INTO reviews (id, product_id, user_id, user_name, rating, title, comment, verified_purchase, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [...rv]
      );
    }

    await tx.execute(
      `INSERT INTO addresses (id, user_id, full_name, phone, line1, line2, city, state, postal_code, label, is_default, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (id) DO NOTHING`,
      ['addr_demo_1', 'usr_demo_customer', 'Aarav Mehta', '+91 98201 44510', '402 Skyline Residency, Bandra West', 'Near Carter Road Promenade', 'Mumbai', 'Maharashtra', '400050', 'Home', 1, now]
    );

    await tx.execute(
      `INSERT INTO notifications (id, user_id, title, message, type, is_read, link, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      ['notif_demo_1', 'usr_demo_customer', 'Welcome to ClickKart', 'Use code WELCOME10 for 10% off orders above ₹999.', 'promo', 0, 'deals', now]
    );
  });
}
