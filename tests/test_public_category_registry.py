from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"


def test_public_category_registry_has_the_agreed_public_categories():
    source = (DOCS / "static" / "categories.js").read_text(encoding="utf-8")
    labels = re.findall(r'Object\.freeze\(\{ label: "([^"]+)"', source)
    expected = [
        "Low Risk Tips",
        "Football",
        "Football VIP",
        "Daily 10+ Odds",
        "Big Risk Big Money",
        "Basketball Tips",
        "Tennis Tips",
        "Combo Tips",
        "Over-Under",
        "Popular Bets",
        "Single Game",
        "Elite VIP",
        "Special VIP",
        "Fixed VIP",
        "HT-FT VIP",
        "Daily 50 Odds",
        "All Sports VIP",
    ]
    assert labels == expected
    assert len(labels) == 17
    assert "Correct Score VIP" not in labels


def test_sidebar_is_generated_from_the_registry_not_hard_coded():
    html = (DOCS / "index.html").read_text(encoding="utf-8")
    app = (DOCS / "static" / "app.js").read_text(encoding="utf-8")
    assert '<nav id="categoryNav" class="category-nav" aria-label="Prediction categories"></nav>' in html
    assert 'static/categories.js?' in html
    assert 'renderCategoryNavigation();' in app
    assert '$("categoryNav").addEventListener("click"' in app


def test_reference_feed_queries_are_scoped_to_selected_registry_category():
    app = (DOCS / "static" / "app.js").read_text(encoding="utf-8")
    assert 'const feedCategory=selectedCategory.feedCategory' in app
    assert 'fetchRows({api_category:"eq."+feedCategory,api_day:"eq.true"})' in app
    assert 'fetchRows({api_category:"eq."+feedCategory,api_day:"eq.false"})' in app
    assert 'category:categoryConfig(category)?.feedCategory||category' in app


def test_reference_and_engine_sources_remain_separate():
    app = (DOCS / "static" / "app.js").read_text(encoding="utf-8")
    assert 'if(source==="elite")' in app
    assert 'else if(!day)' in app
    assert 'fetchEngineArchive("list",category' in app
    assert 'data-source="engine"' in (DOCS / "index.html").read_text(encoding="utf-8")
    assert 'source==="engine"' in app



def test_daily_50_display_label_maps_to_existing_feed_category():
    source = (DOCS / "static" / "categories.js").read_text(encoding="utf-8")
    assert 'label: "Daily 50 Odds", feedCategory: "Daily 50+Odds VIP"' in source
