// Evening Bags page: load collection, group by silhouette tag, render

var eveningObserver = new IntersectionObserver(function(entries) {
  entries.forEach(function(e) {
    if (e.isIntersecting) e.target.classList.add('visible');
  });
}, { threshold: 0.1 });

// Used when the Shopify collection has no description of its own
var SECTION_DESCRIPTIONS = {
  'satin-mini': 'Ring handles and beaded fringe. Just enough for lipstick, keys and a card.',
  'night-safari': 'Bold upholstery fabrics and swishy chainette fringe. Room for your phone, keys and a lipstick.',
  'the-vintage-edit': 'Velvet, lace and tapestry cut from limited designer fabrics. Each one is one of a kind.'
};

function slugToTitle(slug) {
  return slug.split('-').map(function(w) {
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
}

function normalizeEveningProduct(p) {
  var collections = p.collections.edges.map(function(e) { return e.node; });
  var variants = p.variants.edges.map(function(e) { return e.node; });
  var images = p.images.edges.map(function(e) { return { url: e.node.url, altText: e.node.altText }; });
  var hasRealVariants = variants.length > 1 || (variants.length === 1 && variants[0].title !== 'Default Title');
  var minPrice = p.priceRange.minVariantPrice;
  var maxPrice = p.priceRange.maxVariantPrice;
  var priceDisplay = parseFloat(minPrice.amount) !== parseFloat(maxPrice.amount)
    ? 'From ' + formatMoney(minPrice.amount, minPrice.currencyCode)
    : formatMoney(minPrice.amount, minPrice.currencyCode);

  return {
    handle: p.handle,
    title: p.title,
    description: p.descriptionHtml || '',
    descriptionHtml: p.descriptionHtml || '',
    images: images,
    variants: variants,
    hasRealVariants: hasRealVariants,
    priceDisplay: priceDisplay,
    availableForSale: p.availableForSale,
    collections: collections,
    tags: p.tags || [],
    fromApi: true,
  };
}

function getVariantLabel(p) {
  var variants = p.variants.edges.map(function(e) { return e.node; });
  if (variants.length === 1 && variants[0].title !== 'Default Title') {
    return variants[0].title;
  }
  // If only Color option, show color values
  if (variants.length > 0) {
    var opts = variants[0].selectedOptions;
    var colorOpt = opts.find(function(o) { return o.name.toLowerCase() === 'color' || o.name.toLowerCase() === 'fabric'; });
    if (colorOpt) return colorOpt.value;
  }
  return '';
}

async function loadEveningBags() {
  var container = document.getElementById('evening-products-container');
  if (!container) return;

  try {
    var lists = await Promise.all(EVENING_COLLECTIONS.map(function(h) {
      return fetchCollectionProducts(h).catch(function() { return []; });
    }));
    var seen = {};
    var products = [];
    lists.forEach(function(list) {
      list.forEach(function(p) {
        if (!seen[p.handle]) { seen[p.handle] = true; products.push(p); }
      });
    });

    if (products.length === 0) {
      container.innerHTML = '';
      return;
    }

    // Group into sections, preserving order. A product's section comes from:
    // 1. a "silhouette:" tag, 2. a collection titled "silhouette:...",
    // 3. any other collection it's in (e.g. "The Wild Ones"), besides Evening Bags itself.
    var groups = {};
    var groupOrder = [];

    products.forEach(function(p) {
      var cols = p.collections.edges.map(function(e) { return e.node; });
      var key, title, desc = '';
      var silTag = (p.tags || []).find(function(t) { return t.startsWith('silhouette:'); });
      var silCol = cols.find(function(c) { return c.title.startsWith('silhouette:'); });
      var sectionCol = cols.find(function(c) {
        return c.handle !== 'evening-bags' && !c.title.startsWith('silhouette:');
      });

      if (silTag || silCol) {
        key = (silTag || silCol.title).replace('silhouette:', '').trim();
        title = 'The ' + slugToTitle(key);
        if (silCol) desc = silCol.description || '';
      } else if (sectionCol) {
        key = sectionCol.handle;
        title = sectionCol.title;
        desc = sectionCol.description || '';
      } else {
        key = 'other';
        title = 'Evening Bags';
      }

      if (!groups[key]) {
        groups[key] = { title: title, desc: desc || SECTION_DESCRIPTIONS[key] || '', products: [] };
        groupOrder.push(key);
      }
      groups[key].products.push(p);
      if (!groups[key].newest || p.createdAt > groups[key].newest) groups[key].newest = p.createdAt;
    });

    // Section with the most recently added bag goes first (and gets *New)
    groupOrder.sort(function(a, b) {
      return (groups[b].newest || '').localeCompare(groups[a].newest || '');
    });

    container.innerHTML = '';

    groupOrder.forEach(function(key, idx) {
      var group = groups[key];
      var groupProducts = group.products;
      var isNewest = idx === 0;

      var section = document.createElement('section');
      section.className = 'evening-silhouette-section';
      section.id = 'silhouette-' + key;

      var headerHtml =
        '<div class="evening-section-header">' +
        (isNewest ? '<span class="evening-new-badge">*New</span>' : '') +
        '<h2 class="evening-section-title">' + group.title + '</h2>' +
        (group.desc ? '<span class="evening-section-desc">' + group.desc + '</span>' : '') +
        '</div>';

      var gridHtml = '<div class="evening-product-grid">';

      groupProducts.forEach(function(p) {
        var normalized = normalizeEveningProduct(p);
        PRODUCT_DATA[p.handle] = normalized;

        var imgUrl = p.images.edges.length > 0 ? p.images.edges[0].node.url : '';
        var imgAlt = p.images.edges.length > 0 ? (p.images.edges[0].node.altText || p.title) : p.title;
        var isOneOfOne = (p.tags || []).indexOf('one-of-one') >= 0;
        var variantLabel = getVariantLabel(p);

        var imgInner = imgUrl
          ? '<img src="' + imgUrl + '" alt="' + imgAlt.replace(/"/g, '&quot;') + '" loading="lazy">'
          : '';
        var badgeHtml = !p.availableForSale
          ? '<span class="sold-out-badge">Sold out</span>'
          : isOneOfOne
            ? '<span class="one-of-one-badge">One of One</span>'
            : '';

        gridHtml +=
          '<a href="#" class="evening-product-card fade-in" data-handle="' + p.handle + '">' +
          '<div class="evening-product-img">' + imgInner + badgeHtml + '</div>' +
          '<div class="evening-product-info">' +
          '<span class="evening-product-name">' + p.title + '</span>' +
          (variantLabel ? '<span class="evening-product-variant">' + variantLabel + '</span>' : '') +
          '<span class="evening-product-price">' + priceTextHtml(normalized.priceDisplay, normalized) + '</span>' +
          '</div>' +
          '</a>';
      });

      gridHtml += '</div>';
      section.innerHTML = headerHtml + gridHtml;
      container.appendChild(section);

      // Wire up click handlers and observer
      section.querySelectorAll('.evening-product-card').forEach(function(card) {
        var handle = card.getAttribute('data-handle');
        card.addEventListener('click', function(e) {
          e.preventDefault();
          openProduct(handle);
        });
        eveningObserver.observe(card);
      });
    });

  } catch (err) {
    console.error('[Ever Near] Evening bags error:', err);
  }

  // Observe other fade-in elements
  document.querySelectorAll('.fade-in').forEach(function(el) {
    eveningObserver.observe(el);
  });
}

loadEveningBags();
