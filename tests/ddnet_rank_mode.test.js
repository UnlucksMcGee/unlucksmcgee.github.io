// ddnet.html in rankings mode (?mode=rank): one player's finished maps by rank percentile (fixtures/player_rank.json)
const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { REPO, rank_player, load_page, tick, cell_texts } = require("./helpers")

const w = load_page("ddnet.html", { saved_usernames: [rank_player.player, "Eyesore"], query: "?mode=rank" })
const doc = w.document
const player_input = () => doc.querySelector(".username_text_input")
const notice_text = d => d.getElementById("search_notice").hidden ? null
    : d.getElementById("search_notice_text").textContent + " " + [...d.querySelectorAll("#search_notice_list li")].map(li => li.textContent).join(" | ")
const data_rows = () => [...doc.querySelectorAll(".map_section tr")].filter(tr => tr.querySelector("td"))

test("radio defaults and saved name", () => {
    const checked = [...doc.querySelectorAll("input[name=sorting_list]")].filter(i => i.checked).map(i => i.id)
    assert.deepEqual(checked, ["sorting_percentile"])
    assert.equal(doc.getElementById("sorting_percentile").value, "percentile")
    assert.equal(player_input().value, rank_player.player)
    assert.equal(doc.getElementById("ddnet_main").getAttribute("data-mode"), "rank")
    assert.equal(doc.getElementById("mode_tab_rank").getAttribute("aria-selected"), "true")
    assert.equal(doc.getElementById("mode_tab_unfinished").getAttribute("aria-selected"), "false")
    assert.ok(doc.getElementById("map_results_div").classList.contains("wide_tables"))
    // the second saved name is kept (hidden in this mode)
    assert.equal(doc.querySelectorAll(".username_text_input").length, 2)
})

test("search renders finished maps sorted by percentile", async () => {
    w.search()
    await tick()
    assert.deepEqual(w.alerts, [])
    assert.equal(doc.querySelector("#player_results_div a").textContent, "FixturePlayer (5846pts)")

    let finished = 0
    for (const type in rank_player.types) {
        for (const map in rank_player.types[type].maps) {
            if (rank_player.types[type].maps[map].finishes > 0) finished++
        }
    }
    assert.equal(finished, 5)
    assert.equal(data_rows().length, finished)

    // Brutal has only unfinished maps and Solo has none, so no sections for them
    assert.deepEqual([...doc.querySelectorAll(".map_section")].map(s => s.id), ["Novice", "Moderate"])
    assert.deepEqual([...doc.querySelectorAll(".map_section h3")].map(h => h.textContent), ["Novice (3)", "Moderate (2)"])
    assert.equal(doc.getElementById("sort_description").textContent, "Your weakest ranks first: the best maps to improve on")
    assert.deepEqual(cell_texts([...doc.querySelectorAll("#Novice tr")].slice(1)), [
        ["Beta", "2", "251/501", "50.0", "01:08:20 / 01:06:40 / ?"],
        ["Diversity4+", "5", "13603/61453", "77.8", "12:59 / 25:33 / 01:25"],
        ["Alpha", "1", "1/100", "100.0", "00:50 / 01:40 / 00:50"],
    ])
    assert.deepEqual(cell_texts([...doc.querySelectorAll("#Moderate tr")].slice(1)), [
        ["Bloom", "11", "4541/4541", "0.0", "01:01:40 / ? / ?"],
        ["<b>x</b>", "9", "4/10", "66.6", "00:05 / 00:10 / 00:05"],
    ])
    assert.equal(doc.querySelectorAll(".map_section b").length, 0)
    // Team badge in rankings mode too: only Diversity has one, after its link
    const badges = [...doc.querySelectorAll(".map_section .team_badge")]
    assert.equal(badges.length, 1)
    assert.equal(badges[0].previousElementSibling.textContent, "Diversity")

    // Percentile column ascending within each section, values in [0, 100]
    for (const section of doc.querySelectorAll(".map_section")) {
        const percentiles = [...section.querySelectorAll("tr td:nth-child(4)")].map(td => parseFloat(td.textContent))
        for (let i = 1; i < percentiles.length; i++) assert.ok(percentiles[i] >= percentiles[i - 1], section.id)
        assert.ok(percentiles.every(p => p >= 0 && p <= 100))
    }
    // the whole list is saved, so switching back to unfinished-maps mode keeps the other names
    assert.deepEqual(JSON.parse(w.localStorage.getItem("usernames")), [rank_player.player, "Eyesore"])
})

test("re-sorting by name", () => {
    w.display_results("sorting_name")
    assert.deepEqual([...doc.querySelectorAll("#Novice tr td:first-child > a")].map(a => a.textContent), ["Alpha", "Beta", "Diversity"])
    assert.ok(doc.getElementById("sorting_name").checked)
    assert.ok(!doc.getElementById("sorting_percentile").checked)
})

test("type checkboxes hide map types, keep the sort and are remembered", () => {
    const boxes = () => [...doc.querySelectorAll("#type_filter input")]
    const sections = d => [...d.querySelectorAll(".map_section")].map(s => s.id)
    // only types with maps get a checkbox
    assert.deepEqual(boxes().map(b => b.value), ["Novice", "Moderate"])
    assert.ok(boxes().every(b => b.checked))
    boxes()[0].click() // hide Novice
    assert.deepEqual(sections(doc), ["Moderate"])
    assert.ok(doc.getElementById("sorting_name").checked)
    assert.equal(w.localStorage.getItem("ddnet_hidden_types"), '["Novice"]')
    boxes()[1].click() // hide Moderate too
    assert.equal(doc.getElementById("map_results_div").textContent, "None in the ticked map types")
    assert.deepEqual(boxes().map(b => b.checked), [false, false])
    boxes()[0].click()
    boxes()[1].click()
    assert.deepEqual(sections(doc), ["Novice", "Moderate"])
    assert.equal(w.localStorage.getItem("ddnet_hidden_types"), "[]")
})

test("saved hidden types apply to the next search", async () => {
    const page = load_page("ddnet.html", { saved_usernames: [rank_player.player], query: "?mode=rank", storage: { ddnet_hidden_types: '["Moderate"]' } })
    page.search()
    await tick()
    assert.deepEqual([...page.document.querySelectorAll(".map_section")].map(s => s.id), ["Novice"])
    assert.deepEqual([...page.document.querySelectorAll("#type_filter input")].map(b => b.checked), [true, false])
})

test("not-found message", async () => {
    player_input().value = "zzqx no such"
    w.alerts.length = 0
    w.search()
    await tick()
    assert.deepEqual(w.alerts, [])
    assert.match(notice_text(doc), /^Could not load the player: zzqx no such: not found on ddnet\.org/)
    assert.ok(doc.getElementById("remove_skipped_button").hidden) // one box: nothing to remove
    assert.ok(player_input().classList.contains("input_error"))
    assert.equal(doc.getElementById("results_section_div").style.display, "none")
})

test("Search button is disabled while searching and re-enabled after", async () => {
    const button = doc.getElementById("search_button")
    player_input().value = rank_player.player
    w.alerts.length = 0
    w.search()
    assert.ok(button.disabled)
    await tick()
    assert.ok(!button.disabled)
    assert.deepEqual(w.alerts, [])

    player_input().value = "NetFail"
    w.search()
    assert.ok(button.disabled)
    await tick()
    assert.ok(!button.disabled)
    assert.deepEqual(w.alerts, [])
    assert.equal(notice_text(doc), "Could not load the player: NetFail: couldn't reach ddnet.org")
})

test("no uncaught page script errors", () => {
    assert.deepEqual(w.jsdom_errors, [])
})

test("works with no map_data at all", async () => {
    const bare = load_page("ddnet.html", { saved_usernames: [rank_player.player], map_data: null, query: "?mode=rank" })
    assert.equal(bare.document.getElementById("map_data_last_updated_p").textContent, "Map times last updated: ?")
    bare.search()
    await tick()
    assert.deepEqual(bare.alerts, [])
    const alpha = [...bare.document.querySelectorAll("#Novice tr")].find(tr => tr.children[0].textContent == "Alpha")
    assert.equal(alpha.children[4].textContent, "00:50 / ? / ?")
    assert.deepEqual(bare.jsdom_errors, [])
})

test("switching modes clears results, drops a loading search and updates the URL", async () => {
    const page = load_page("ddnet.html", { saved_usernames: [rank_player.player, "Eyesore"], query: "?mode=rank" })
    const d = page.document
    page.search()
    await tick()
    assert.equal(d.getElementById("results_section_div").style.display, "block")

    page.set_mode("unfinished")
    assert.equal(d.getElementById("ddnet_main").getAttribute("data-mode"), "unfinished")
    assert.equal(page.location.search, "")
    assert.equal(d.getElementById("results_section_div").style.display, "none")
    assert.ok(d.getElementById("sorting_easiest").checked)
    assert.equal(d.getElementById("sort_description").textContent, "Fewest points first, then most finishes")
    assert.ok(!d.getElementById("map_results_div").classList.contains("wide_tables"))

    // a rank search still loading when the mode changes must not show its results
    page.set_mode("rank")
    assert.equal(page.location.search, "?mode=rank")
    page.search()
    assert.ok(d.getElementById("search_button").disabled)
    page.set_mode("unfinished")
    assert.ok(!d.getElementById("search_button").disabled)
    await tick()
    assert.equal(d.getElementById("results_section_div").style.display, "none")
    assert.equal(d.querySelectorAll(".map_section").length, 0)
    assert.deepEqual(page.alerts, [])
    assert.deepEqual(page.jsdom_errors, [])
})

test("an empty first name gives a message in rankings mode", () => {
    const page = load_page("ddnet.html", { query: "?mode=rank" })
    page.document.querySelector(".username_text_input").value = ""
    page.search()
    assert.deepEqual(page.alerts, [])
    assert.equal(notice_text(page.document), "Enter a player name to search. ")
    assert.deepEqual(page.fetch_log, [])
})

test("old ddnet_rank.html redirects to rankings mode", () => {
    const html = fs.readFileSync(path.join(REPO, "ddnet_rank.html"), "utf8")
    assert.match(html, /window\.location\.replace\("ddnet\.html\?mode=rank"\)/)
    assert.match(html, /http-equiv="refresh" content="0; url=ddnet\.html\?mode=rank"/)
})
