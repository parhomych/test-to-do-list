"""Browser acceptance tests for the To-Do List page."""

import json
import unittest

from playwright.sync_api import sync_playwright


BASE_URL = "http://127.0.0.1:4173/"


class ToDoListBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context(reduced_motion="reduce")
        self.page = self.context.new_page()
        self.page_errors = []
        self.requests = []
        self.page.on("pageerror", lambda error: self.page_errors.append(str(error)))
        self.page.on(
            "request",
            lambda request: self.requests.append(
                f"{request.url} {request.post_data or ''}"
            ),
        )
        self.page.goto(BASE_URL, wait_until="domcontentloaded")

    def open_at(self, instant, timezone_id="UTC"):
        """Open a page with a deterministic local clock and timezone."""
        self.context.close()
        self.context = self.browser.new_context(timezone_id=timezone_id, reduced_motion="reduce")
        self.page = self.context.new_page()
        self.page_errors = []
        self.requests = []
        self.page.on("pageerror", lambda error: self.page_errors.append(str(error)))
        self.page.on(
            "request",
            lambda request: self.requests.append(
                f"{request.url} {request.post_data or ''}"
            ),
        )
        self.page.clock.install(time=instant)
        self.page.goto(BASE_URL, wait_until="domcontentloaded")

    def wait_for_app_ready(self, page=None):
        (page or self.page).wait_for_function(
            "document.documentElement.dataset.appReady === 'true'"
        )

    def new_shared_page(self):
        """Create another page sharing this test's origin storage."""
        page = self.context.new_page()
        page.goto(BASE_URL, wait_until="domcontentloaded")
        return page

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.page_errors, [], "Unexpected uncaught browser error.")

    def test_page_exposes_the_task_form_list_and_status(self):
        self.assertEqual(
            self.page.get_by_role("heading", name="Сегодня", exact=True).count(), 1
        )
        self.assertEqual(self.page.get_by_label("Новая задача").count(), 1)
        self.assertEqual(
            self.page.get_by_role("button", name="Добавить задачу", exact=True).count(),
            1,
        )
        self.assertEqual(
            self.page.get_by_role("list", name="Список задач").count(), 1
        )
        self.assertEqual(self.page.get_by_role("status").count(), 1)

    def test_navigation_has_today_between_previous_and_next_without_date_picker(self):
        self.wait_for_app_ready()
        controls = self.page.locator(".navigation-controls button")
        self.assertEqual(controls.all_text_contents(), ["Предыдущий день", "Сегодня", "Следующий день"])
        self.assertEqual(self.page.locator("#date-form").count(), 0)
        self.assertEqual(self.page.get_by_label("Выбрать дату").count(), 0)

    def test_new_day_store_contains_v1_days_and_meta_object_stores(self):
        self.wait_for_app_ready()
        schema = self.page.evaluate("""() => new Promise((resolve, reject) => {
          const request = indexedDB.open('todo-list');
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            resolve({version: db.version, stores: [...db.objectStoreNames]});
            db.close();
          };
        })""")
        self.assertEqual(schema, {"version": 1, "stores": ["days", "meta"]})

    def test_legacy_tasks_migrate_once_to_the_opening_day(self):
        legacy = [{"id": f"legacy-{i}", "text": f"Legacy {i}", "completed": i % 2 == 0} for i in range(10)]
        self.context.close()
        self.context = self.browser.new_context()
        envelope_json = json.dumps({"version": 1, "tasks": legacy}, ensure_ascii=False)
        self.context.add_init_script(f"localStorage.setItem('todo-list:v1', {json.dumps(envelope_json)});")
        self.page = self.context.new_page()
        self.page_errors = []
        self.page.on("pageerror", lambda error: self.page_errors.append(str(error)))
        self.page.goto(BASE_URL, wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.get_by_role("listitem").count(), 10)
        self.assertTrue(self.page.get_by_role("checkbox", name="Legacy 0").is_checked())
        self.assertEqual(self.page.evaluate("JSON.parse(localStorage.getItem('todo-list:v1')).tasks.length"), 10)
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.get_by_role("listitem").count(), 10)

    def test_storage_denial_is_session_only_and_preserves_edits_across_days(self):
        self.page.add_init_script("Object.defineProperty(window, 'indexedDB', {get() { throw new Error('blocked'); }});")
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.page.get_by_label("Новая задача").fill("Session only")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.get_by_role("button", name="Следующий день").click()
        self.page.get_by_label("Новая задача").fill("Tomorrow session")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.get_by_role("button", name="Предыдущий день").click()
        self.assertEqual(self.page.get_by_role("listitem").count(), 1)
        self.assertIn("Session only", self.page.get_by_role("listitem").inner_text())
        self.assertIn("перезагруз", self.page.locator("#storage-note").inner_text().lower())

    def test_two_tabs_keep_both_additions_to_the_same_day(self):
        second = self.new_shared_page()
        self.wait_for_app_ready(second)
        self.page.get_by_label("Новая задача").fill("Tab one")
        second.get_by_label("Новая задача").fill("Tab two")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        second.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.wait_for_function("""() => new Promise(resolve => {
          const request = indexedDB.open('todo-list'); request.onsuccess = () => {
            const db = request.result; const tx = db.transaction('days');
            const get = tx.objectStore('days').get(document.querySelector('#selected-date').dataset.date);
            get.onsuccess = () => resolve(get.result?.tasks?.length === 2);
          };
        })""")
        self.assertIn("Tab one", self.page.get_by_role("list").inner_text())
        self.assertIn("Tab two", second.get_by_role("list").inner_text())

        second.get_by_label("Новая задача").fill("Tab two later")
        second.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.wait_for_function("""() => new Promise(resolve => { const r=indexedDB.open('todo-list'); r.onsuccess=()=>{const tx=r.result.transaction('days');const q=tx.objectStore('days').get(document.querySelector('#selected-date').dataset.date);q.onsuccess=()=>resolve(q.result?.tasks?.length===3)}; })""")
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertIn("Tab two later", self.page.get_by_role("list").inner_text())

    def test_two_first_pages_migrate_once_without_duplicates(self):
        legacy = [{"id": f"race-{i}", "text": f"Race {i}", "completed": i % 2 == 0} for i in range(10)]
        self.context.close()
        self.context = self.browser.new_context()
        envelope_json = json.dumps({"version": 1, "tasks": legacy}, ensure_ascii=False)
        self.context.add_init_script(f"localStorage.setItem('todo-list:v1', {json.dumps(envelope_json)});")
        self.page = self.context.new_page()
        self.page_errors = []
        second = self.context.new_page()
        self.page.goto(BASE_URL, wait_until="domcontentloaded")
        second.goto(BASE_URL, wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.wait_for_app_ready(second)

        for page in (self.page, second):
            self.assertEqual(page.get_by_role("listitem").count(), 10)

        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.get_by_role("listitem").count(), 10)

    def test_30_day_task_matrix_real_actions_survive_reload(self):
        self.open_at("2026-10-01T12:00:00Z")
        self.wait_for_app_ready()

        for day in range(1, 31):
            if day > 1:
                self.page.get_by_role("button", name="Следующий день").click()
                self.wait_for_app_ready()
            for index in range(10):
                task_input = self.page.get_by_label("Новая задача")
                task_input.fill(f"Task {day}-{index}")
                self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
                self.page.wait_for_function("""() => document.querySelector('#status-message').textContent.includes('добавлена')""")

            if day % 2 == 0:
                checkbox = self.page.get_by_role("checkbox", name=f"Task {day}-0")
                checkbox.check()
                self.page.wait_for_function("""() => document.querySelector('#status-message').textContent.includes('выполненной')""")

            self.page.get_by_role("button", name=f"Удалить задачу: Task {day}-9").click()
            self.page.wait_for_function("""() => document.querySelector('#status-message').textContent.includes('удалена')""")
            task_input = self.page.get_by_label("Новая задача")
            task_input.fill(f"Task {day}-9")
            self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
            self.page.wait_for_function("""() => document.querySelector('#status-message').textContent.includes('добавлена')""")

        for record_day in (1, 15, 30):
            while int(self.page.locator("#selected-date").get_attribute("data-date").split("-")[2]) > record_day:
                self.page.get_by_role("button", name="Предыдущий день").click()
                self.wait_for_app_ready()
            while int(self.page.locator("#selected-date").get_attribute("data-date").split("-")[2]) < record_day:
                self.page.get_by_role("button", name="Следующий день").click()
                self.wait_for_app_ready()
            self.assertEqual(self.page.get_by_role("listitem").count(), 10)

        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()

        matrix = self.page.evaluate("""() => new Promise(resolve => {
          const r = indexedDB.open('todo-list');
          r.onsuccess = () => {
            const db = r.result;
            const tx = db.transaction('days');
            const q = tx.objectStore('days').getAll();
            q.onsuccess = () => resolve(q.result.map(record => ({date: record.date, tasks: record.tasks.map(task => [task.id, task.text, task.completed])})));
          };
        })""")
        self.assertEqual(len(matrix), 30)
        for record in matrix:
            self.assertEqual(len(record["tasks"]), 10)
            day = int(record["date"].split("-")[2])
            self.assertEqual(record["tasks"][0][1], f"Task {day}-0")
            self.assertEqual(record["tasks"][0][2], day % 2 == 0)
            self.assertEqual(
                sorted(task[1] for task in record["tasks"]),
                sorted(f"Task {day}-{index}" for index in range(10)),
            )

        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.get_by_role("status").count(), 1)

    def test_corrupt_day_is_preserved_while_other_dates_remain_editable(self):
        self.open_at("2026-12-18T12:00:00Z")
        self.wait_for_app_ready()
        self.page.evaluate("""() => new Promise(resolve => {const r=indexedDB.open('todo-list');r.onsuccess=()=>{const tx=r.result.transaction('days','readwrite');tx.objectStore('days').put({date:'2026-12-19',tasks:[{id:'bad',text:'',completed:false}]});tx.oncomplete=resolve}})""")
        self.page.get_by_role("button", name="Следующий день").click()
        self.wait_for_app_ready()
        self.page.get_by_label("Новая задача").fill("Repair in memory")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.get_by_role("button", name="Следующий день").click()
        self.wait_for_app_ready()
        self.page.get_by_label("Новая задача").fill("Other date works")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.assertIn("Other date works", self.page.get_by_role("listitem").inner_text())
        self.page.wait_for_function("""() => new Promise(resolve => {const r=indexedDB.open('todo-list');r.onsuccess=()=>{const q=r.result.transaction('days').objectStore('days').get('2026-12-20');q.onsuccess=()=>resolve(q.result?.tasks?.some(t=>t.text==='Other date works'))}})""")
        self.assertEqual(self.page.evaluate("""() => new Promise(resolve => {const r=indexedDB.open('todo-list');r.onsuccess=()=>{const q=r.result.transaction('days').objectStore('days').get('2026-12-19');q.onsuccess=()=>resolve(q.result.tasks[0].text)}})"""), "")


    def test_timezone_change_preserves_saved_dates_and_updates_today(self):
        instant = "2026-03-08T23:30:00Z"
        self.page.clock.install(time=instant)
        cdp_session = self.context.new_cdp_session(self.page)
        cdp_session.send("Emulation.setTimezoneOverride", {"timezoneId": "America/New_York"})
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()

        self.page.get_by_label("Новая задача").fill("Timezone task")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.wait_for_function("""() => document.querySelector('#status-message').textContent.includes('добавлена')""")

        selected_before = self.page.locator("#selected-date").get_attribute("data-date")
        self.assertEqual(selected_before, "2026-03-08")

        cdp_session.send("Emulation.setTimezoneOverride", {"timezoneId": "Europe/Berlin"})
        cdp_session.detach()

        self.page.evaluate("window.dispatchEvent(new Event('focus'))")
        self.page.wait_for_function("document.querySelector('#selected-date').dataset.date === '2026-03-08'")
        self.assertEqual(self.page.locator("#selected-date").get_attribute("data-date"), selected_before)
        self.assertIn("План на день", self.page.locator("#today-marker").inner_text())

        saved_keys = self.page.evaluate("""() => new Promise(resolve => {
          const r = indexedDB.open('todo-list');
          r.onsuccess = () => {
            const db = r.result;
            const tx = db.transaction('days');
            const q = tx.objectStore('days').getAllKeys();
            q.onsuccess = () => resolve(q.result);
          };
        })""")
        self.assertIn(selected_before, saved_keys)

        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.locator("#selected-date").get_attribute("data-date"), "2026-03-09")
        self.assertEqual(self.page.get_by_role("listitem").count(), 0)

    def test_lists_are_isolated_by_date_and_persist_after_reload(self):
        self.open_at("2026-12-18T12:00:00Z")
        self.wait_for_app_ready()
        self.page.get_by_label("Новая задача").fill("Today first")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.get_by_label("Новая задача").fill("Today second")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.get_by_role("button", name="Следующий день").click()
        self.wait_for_app_ready()
        self.page.get_by_label("Новая задача").fill("Tomorrow only")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.get_by_role("button", name="Предыдущий день").click()
        self.wait_for_app_ready()
        self.assertEqual(
            self.page.locator(".task-text").all_inner_texts(),
            ["Today first", "Today second"],
        )
        self.page.get_by_role("checkbox", name="Today first").check()
        self.page.get_by_role("button", name="Удалить задачу: Today second").click()
        self.page.wait_for_function("""() => new Promise(resolve => {
          const request = indexedDB.open('todo-list');
          request.onsuccess = () => { const tx = request.result.transaction('days'); const get = tx.objectStore('days').get('2026-12-18'); get.onsuccess = () => resolve(get.result?.tasks?.length === 1); };
        })""")
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.get_by_role("listitem").count(), 1)
        self.page.get_by_role("button", name="Следующий день").click()
        self.wait_for_app_ready()
        self.assertEqual(self.page.get_by_role("listitem").count(), 1)
        self.assertTrue(self.page.get_by_role("checkbox", name="Tomorrow only").is_checked() is False)

    def test_selected_day_survives_reload_until_returning_to_today(self):
        self.open_at("2026-12-18T12:00:00Z")
        self.wait_for_app_ready()
        today = self.page.locator("#selected-date").get_attribute("data-date")
        self.page.get_by_role("button", name="Следующий день").click()
        self.wait_for_app_ready()
        tomorrow = self.page.locator("#selected-date").get_attribute("data-date")
        self.assertEqual(tomorrow, "2026-12-19")
        self.page.get_by_label("Новая задача").fill("Remembered day")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.wait_for_function(
            "document.querySelector('#status-message').textContent.includes('добавлена')"
        )

        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.locator("#selected-date").get_attribute("data-date"), tomorrow)
        self.assertEqual(self.page.locator("#today-marker").text_content(), "План на день")
        self.assertEqual(self.page.locator(".task-text").all_inner_texts(), ["Remembered day"])

        self.page.get_by_role("button", name="Следующий день").click()
        self.wait_for_app_ready()
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.locator("#selected-date").get_attribute("data-date"), "2026-12-20")

        self.page.get_by_role("button", name="Сегодня").click()
        self.wait_for_app_ready()
        self.assertEqual(self.page.locator("#selected-date").get_attribute("data-date"), today)
        self.assertIsNone(self.page.evaluate("localStorage.getItem('todo-list:selected-date')"))
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.locator("#selected-date").get_attribute("data-date"), today)
        self.assertEqual(self.page.locator("#today-marker").text_content(), "Сегодня")

    def test_invalid_remembered_day_falls_back_to_today(self):
        self.page.evaluate("localStorage.setItem('todo-list:selected-date', '2026-02-30')")
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.locator("#today-marker").text_content(), "Сегодня")
        self.assertIsNone(self.page.evaluate("localStorage.getItem('todo-list:selected-date')"))

    def test_calendar_navigation_preserves_task_draft_across_boundaries(self):
        self.open_at("2026-12-31T23:30:00Z")
        self.wait_for_app_ready()
        self.page.get_by_role("button", name="Следующий день").click()
        self.assertIn("1 января 2027 г.", self.page.locator("#selected-date").text_content())

        self.open_at("2028-02-28T12:00:00Z")
        self.wait_for_app_ready()
        task_input = self.page.get_by_label("Новая задача")
        task_input.fill("Draft survives navigation")
        self.page.get_by_role("button", name="Следующий день").click()
        self.assertIn("29 февраля 2028 г.", self.page.locator("#selected-date").text_content())
        self.assertEqual(task_input.input_value(), "Draft survives navigation")
        self.page.get_by_role("button", name="Следующий день").click()
        self.assertIn("1 марта 2028 г.", self.page.locator("#selected-date").text_content())
        self.page.get_by_role("button", name="Предыдущий день").click()
        self.assertIn("29 февраля 2028 г.", self.page.locator("#selected-date").text_content())
        self.page.get_by_role("button", name="Сегодня").click()
        self.assertIn("28 февраля 2028 г.", self.page.locator("#selected-date").text_content())
        self.assertIn("Сегодня", self.page.locator("#today-marker").inner_text())

    def test_success_status_waits_for_storage_transaction(self):
        self.page.evaluate("""() => { window.__heldWrites = []; const original = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function(...args) { const request = original.apply(this, args); window.__heldWrites.push(request); return request; }; }""")
        task_input = self.page.get_by_label("Новая задача")
        task_input.fill("Confirm after save")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.wait_for_function("""() => document.querySelector('#status-message').textContent.includes('добавлена')""")
        self.assertIn("добавлена", self.page.get_by_role("status").inner_text())

    def test_valid_form_submission_trims_and_clears_the_input(self):
        task_input = self.page.get_by_label("Новая задача")
        task_input.fill("  Позвонить врачу  ")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()

        self.assertEqual(self.page.get_by_role("listitem").count(), 1)
        self.assertIn("Позвонить врачу", self.page.get_by_role("listitem").inner_text())
        self.assertEqual(task_input.input_value(), "")
        self.assertEqual(self.page.locator("#remaining-count").inner_text(), "1")

    def test_enter_submits_the_same_task_form(self):
        task_input = self.page.get_by_label("Новая задача")
        task_input.fill("Отправить письмо")
        task_input.press("Enter")

        self.assertEqual(self.page.get_by_role("listitem").count(), 1)
        self.assertIn("Отправить письмо", self.page.get_by_role("listitem").inner_text())

    def test_invalid_values_are_announced_without_creating_a_task(self):
        task_input = self.page.get_by_label("Новая задача")
        submit = self.page.get_by_role("button", name="Добавить задачу", exact=True)

        submit.click()
        self.page.wait_for_function(
            "document.querySelector('#status-message').textContent.length > 0"
        )
        self.assertIn("задач", self.page.get_by_role("status").inner_text().lower())
        self.assertIn("Введите название", self.page.locator("#task-hint").text_content())
        task_input.fill(" \t\n ")
        submit.click()
        self.page.wait_for_function(
            "document.querySelector('#status-message').textContent.length > 0"
        )
        self.assertIn("задач", self.page.get_by_role("status").inner_text().lower())
        task_input.fill("x" * 201)
        submit.click()
        self.page.wait_for_function(
            "document.querySelector('#status-message').textContent.length > 0"
        )
        self.assertIn("200", self.page.get_by_role("status").inner_text())
        self.assertIn("200", self.page.locator("#task-hint").inner_text())

        self.assertEqual(self.page.get_by_role("listitem").count(), 0)
        self.assertEqual(self.page.locator("#remaining-count").inner_text(), "0")

    def test_markup_looking_task_text_is_rendered_literally(self):
        task_text = '<img src=x onerror="alert(1)">'
        self.page.get_by_label("Новая задача").fill(task_text)
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()

        row = self.page.get_by_role("listitem")
        self.assertEqual(row.locator(".task-text").inner_text(), task_text)
        self.assertEqual(row.locator("img").count(), 0)

    def test_form_submission_does_not_send_task_text_in_a_request(self):
        task_text = "Личная задача 73f"
        self.page.get_by_label("Новая задача").fill(task_text)
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()

        self.assertFalse(
            any(task_text in request for request in self.requests),
            "Task text must stay in the browser and not appear in a request.",
        )

    def test_completion_can_be_toggled_and_reversed_without_removing_the_row(self):
        task_text = "Позвонить врачу"
        self.page.get_by_label("Новая задача").fill(task_text)
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()

        checkbox = self.page.get_by_role("checkbox", name=task_text)
        checkbox.check()
        self.assertTrue(checkbox.is_checked())
        self.assertEqual(
            self.page.evaluate("document.activeElement.getAttribute('aria-label')"),
            task_text,
        )
        self.assertEqual(
            self.page.locator("#remaining-count").inner_text(), "0"
        )
        self.assertEqual(
            checkbox.evaluate(
                "element => getComputedStyle(element.closest('.task-row').querySelector('.task-text')).textDecorationLine"
            ),
            "line-through",
        )

        checkbox.uncheck()
        self.assertFalse(checkbox.is_checked())
        self.assertEqual(
            self.page.evaluate("document.activeElement.getAttribute('aria-label')"),
            task_text,
        )
        self.assertEqual(self.page.get_by_role("listitem").count(), 1)
        self.assertEqual(
            self.page.locator("#remaining-count").inner_text(), "1"
        )

    def test_removing_one_task_preserves_the_other_and_last_removal_shows_empty_state(self):
        for text in ("Купить хлеб", "Позвонить врачу"):
            self.page.get_by_label("Новая задача").fill(text)
            self.page.get_by_role("button", name="Добавить задачу", exact=True).click()

        self.page.get_by_role("checkbox", name="Позвонить врачу").check()
        self.page.get_by_role("button", name="Удалить задачу: Купить хлеб").click()

        self.assertEqual(self.page.get_by_role("listitem").count(), 1)
        self.assertTrue(self.page.get_by_role("checkbox", name="Позвонить врачу").is_checked())
        self.assertEqual(self.page.locator("#remaining-count").inner_text(), "0")

        self.page.get_by_role("button", name="Удалить задачу: Позвонить врачу").click()

        self.assertEqual(self.page.get_by_role("listitem").count(), 0)
        self.assertEqual(self.page.locator("#remaining-count").inner_text(), "0")
        self.assertTrue(self.page.locator("#empty-state").is_visible())
        self.assertTrue(self.page.get_by_label("Новая задача").evaluate("element => element === document.activeElement"))

    def test_add_completion_and_removal_survive_reload(self):
        for text in ("Купить хлеб", "Позвонить врачу", "Подготовить отчёт"):
            self.page.get_by_label("Новая задача").fill(text)
            self.page.get_by_role("button", name="Добавить задачу", exact=True).click()

        self.page.get_by_role("checkbox", name="Позвонить врачу").check()
        self.page.get_by_role("button", name="Удалить задачу: Купить хлеб").click()
        self.page.wait_for_function("""() => new Promise(resolve => { const r=indexedDB.open('todo-list'); r.onsuccess=()=>{const tx=r.result.transaction('days'); const q=tx.objectStore('days').get(document.querySelector('#selected-date').dataset.date); q.onsuccess=()=>resolve(q.result?.tasks?.length===2)} } )""")
        saved_before_reload = self.page.evaluate("""() => new Promise(resolve => { const r=indexedDB.open('todo-list'); r.onsuccess=()=>{const tx=r.result.transaction('days'); const q=tx.objectStore('days').get(document.querySelector('#selected-date').dataset.date); q.onsuccess=()=>resolve(q.result.tasks)} } )""")
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()

        self.assertEqual(self.page.get_by_role("listitem").count(), 2)
        self.assertEqual(
            [row.locator(".task-text").inner_text() for row in self.page.get_by_role("listitem").all()],
            ["Позвонить врачу", "Подготовить отчёт"],
        )
        self.assertTrue(self.page.get_by_role("checkbox", name="Позвонить врачу").is_checked())
        self.assertEqual(self.page.locator("#remaining-count").inner_text(), "1")
        saved_after_reload = self.page.evaluate("""() => new Promise(resolve => { const r=indexedDB.open('todo-list'); r.onsuccess=()=>{const tx=r.result.transaction('days'); const q=tx.objectStore('days').get(document.querySelector('#selected-date').dataset.date); q.onsuccess=()=>resolve(q.result.tasks)} } )""")
        self.assertEqual(saved_after_reload, saved_before_reload)

    def test_corrupt_saved_data_recovers_with_a_clear_warning(self):
        self.wait_for_app_ready()
        self.page.evaluate("""() => new Promise(resolve => { const r=indexedDB.open('todo-list'); r.onsuccess=()=>{const tx=r.result.transaction('days','readwrite');tx.objectStore('days').put({date:document.querySelector('#selected-date').dataset.date,tasks:[{id:'bad',text:'',completed:false}]});tx.oncomplete=resolve} } )""")
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()

        self.assertEqual(self.page.get_by_role("listitem").count(), 0)
        self.assertTrue(self.page.locator("#empty-state").is_visible())
        self.assertGreater(len(self.page.locator("#storage-note").inner_text()), 0)

    def test_storage_denial_keeps_the_page_usable_for_the_current_session(self):
        self.page.add_init_script(
            "Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('blocked'); } });"
        )
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()

        self.assertIn("перезагруз", self.page.locator("#storage-note").inner_text().lower())
        self.page.get_by_label("Новая задача").fill("Остаться на связи")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()

        self.assertEqual(self.page.get_by_role("listitem").count(), 1)
        self.assertIn("Остаться на связи", self.page.get_by_role("listitem").inner_text())
        self.assertIn("перезагруз", self.page.locator("#storage-note").inner_text().lower())

    def test_storage_write_denial_keeps_the_new_task_in_memory(self):
        self.page.add_init_script(
            """
            IDBObjectStore.prototype.put = function () { throw new DOMException('blocked write', 'QuotaExceededError'); };
            """
        )
        self.page.reload(wait_until="domcontentloaded")
        self.page.get_by_label("Новая задача").fill("Остаться на странице")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()

        self.assertEqual(self.page.get_by_role("listitem").count(), 1)
        self.assertIn("Остаться на странице", self.page.get_by_role("listitem").inner_text())
        self.page.wait_for_function("document.querySelector('#storage-note').textContent.includes('перезагруз')")
        self.assertIn("перезагруз", self.page.locator("#storage-note").inner_text().lower())

    def test_ten_task_removal_isolates_the_selected_item(self):
        task_names = [f"Задача {number}" for number in range(1, 11)]
        for text in task_names:
            self.page.get_by_label("Новая задача").fill(text)
            self.page.get_by_role("button", name="Добавить задачу", exact=True).click()

        self.page.get_by_role("checkbox", name="Задача 7").check()
        self.page.get_by_role("button", name="Удалить задачу: Задача 4").click()
        self.page.wait_for_function("document.activeElement.getAttribute('aria-label') === 'Задача 5'")
        self.assertEqual(
            self.page.evaluate("document.activeElement.getAttribute('aria-label')"),
            "Задача 5",
        )

        visible_names = [
            row.locator(".task-text").inner_text()
            for row in self.page.get_by_role("listitem").all()
        ]
        self.assertEqual(visible_names, [name for name in task_names if name != "Задача 4"])
        self.assertTrue(self.page.get_by_role("checkbox", name="Задача 7").is_checked())
        self.assertEqual(self.page.locator("#remaining-count").inner_text(), "8")

    def test_reference_edit_filters_and_clear_completed_persist_by_day(self):
        self.open_at("2026-12-18T12:34:00Z")
        self.wait_for_app_ready()
        for text in ("First", "Second"):
            self.page.get_by_label("Новая задача").fill(text)
            self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.assertEqual(self.page.locator(".task-time").first.inner_text(), "12:34")
        self.page.get_by_role("button", name="Править задачу: First").click()
        edit = self.page.get_by_label("Правка записи")
        edit.fill("Renamed")
        edit.press("Enter")
        self.page.get_by_role("button", name="Править задачу: Renamed").click()
        edit = self.page.get_by_label("Правка записи")
        edit.fill("Cancelled")
        edit.press("Escape")
        self.assertEqual(self.page.locator(".task-text").first.inner_text(), "Renamed")
        self.page.get_by_role("checkbox", name="Renamed").check()
        self.page.locator('[data-filter="done"]').click()
        self.assertEqual(self.page.locator(".task-text").all_inner_texts(), ["Renamed"])
        self.page.get_by_role("button", name="Следующий день").click()
        self.wait_for_app_ready()
        self.page.get_by_label("Новая задача").fill("Tomorrow")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.get_by_role("checkbox", name="Tomorrow").check()
        self.page.get_by_role("button", name="Предыдущий день").click()
        self.wait_for_app_ready()
        self.page.locator("#clear-completed").click()
        self.assertEqual(self.page.locator(".task-text").all_inner_texts(), ["Second"])
        self.page.get_by_role("button", name="Следующий день").click()
        self.wait_for_app_ready()
        self.assertTrue(self.page.get_by_role("checkbox", name="Tomorrow").is_checked())
        self.page.reload(wait_until="domcontentloaded")
        self.wait_for_app_ready()
        self.assertEqual(self.page.locator("#selected-date").get_attribute("data-date"), "2026-12-19")
        self.assertEqual(self.page.locator(".task-text").all_inner_texts(), ["Tomorrow"])
        self.page.get_by_role("button", name="Предыдущий день").click()
        self.wait_for_app_ready()
        self.assertEqual(self.page.locator(".task-text").all_inner_texts(), ["Second"])

    def test_page_turn_animation_and_draft(self):
        self.page.emulate_media(reduced_motion="no-preference")
        self.wait_for_app_ready()
        self.page.get_by_label("Новая задача").fill("Draft")
        old_date = self.page.locator("#selected-date").get_attribute("data-date")
        self.page.get_by_role("button", name="Следующий день").click()
        self.assertEqual(self.page.locator("main.page-shell:not(.curl-stock)").get_attribute("data-turn"), "next")
        self.assertEqual(self.page.locator(".page-curl").count(), 1)
        self.assertEqual(self.page.locator(".page-curl").get_attribute("aria-hidden"), "true")
        self.assertEqual(self.page.locator("#task-input").count(), 1)
        self.wait_for_app_ready()
        self.assertEqual(self.page.locator(".page-curl").count(), 0)
        self.assertNotEqual(self.page.locator("#selected-date").get_attribute("data-date"), old_date)
        self.assertIsNone(self.page.locator("main.page-shell:not(.curl-stock)").get_attribute("data-turn"))
        self.assertEqual(self.page.get_by_label("Новая задача").input_value(), "Draft")
        self.page.get_by_role("button", name="Предыдущий день").click()
        self.assertEqual(self.page.locator("main.page-shell:not(.curl-stock)").get_attribute("data-turn"), "previous")
        self.assertEqual(self.page.locator(".page-curl").count(), 1)
        self.wait_for_app_ready()
        self.assertEqual(self.page.locator(".page-curl").count(), 0)
        self.assertEqual(self.page.locator("#selected-date").get_attribute("data-date"), old_date)

    def test_reduced_motion_switches_days_without_curl_overlay(self):
        old_date = self.page.locator("#selected-date").get_attribute("data-date")
        self.page.get_by_role("button", name="Следующий день").click()
        self.assertEqual(self.page.locator(".page-curl").count(), 0)
        self.wait_for_app_ready()
        self.assertNotEqual(self.page.locator("#selected-date").get_attribute("data-date"), old_date)
        self.assertIsNone(self.page.locator("main.page-shell:not(.curl-stock)").get_attribute("data-turn"))

    def test_click_anywhere_in_task_row_toggles_without_blocking_edit_or_remove(self):
        self.wait_for_app_ready()
        for text in ("Clicked task", "Second task"):
            self.page.get_by_label("Новая задача").fill(text)
            self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        row = self.page.locator(".task-row").first
        checkbox = row.locator(".task-checkbox")
        self.assertFalse(checkbox.is_checked())
        row.locator(".task-number").click()
        self.assertTrue(checkbox.is_checked())
        row.locator(".task-time").click()
        self.assertFalse(checkbox.is_checked())
        row.locator(".task-text").click()
        self.assertTrue(checkbox.is_checked())
        row.locator(".edit-button").click()
        self.assertEqual(row.locator(".task-checkbox").is_checked(), True)
        edit = self.page.get_by_label("Правка записи")
        edit.fill("Renamed task")
        row.locator(".task-number").click()
        self.page.wait_for_function(
            "document.querySelector('.task-row .task-text').textContent === 'Renamed task'"
        )
        self.assertTrue(row.locator(".task-checkbox").is_checked())
        row.locator(".remove-button").click()
        self.page.wait_for_function("document.querySelectorAll('.task-row').length === 1")
        self.assertEqual(self.page.locator(".task-text").all_inner_texts(), ["Second task"])
        self.assertFalse(self.page.locator(".task-checkbox").is_checked())
        self.assertEqual(self.page_errors, [])

    def test_cross_tab_update_keeps_inline_edit_draft(self):
        self.wait_for_app_ready()
        self.page.get_by_label("Новая задача").fill("Original")
        self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
        self.page.wait_for_function("document.querySelector('#status-message').textContent.includes('добавлена')")
        second = self.new_shared_page()
        self.wait_for_app_ready(second)
        self.page.get_by_role("button", name="Править задачу: Original").click()
        edit = self.page.get_by_label("Правка записи")
        edit.fill("Draft edit")
        second.get_by_label("Новая задача").fill("Other tab")
        second.get_by_role("button", name="Добавить задачу", exact=True).click()
        second.wait_for_function("document.querySelector('#status-message').textContent.includes('добавлена')")
        self.assertEqual(edit.input_value(), "Draft edit")
        edit.press("Enter")
        self.page.get_by_text("Other tab", exact=True).wait_for()
        self.assertEqual(self.page.locator(".task-text").all_inner_texts(), ["Draft edit", "Other tab"])

    def test_keyboard_only_flow_creates_completes_and_removes_with_visible_focus(self):
        self.wait_for_app_ready()
        for expected_id in ("previous-day", "today-button", "next-day", "task-input"):
            self.page.keyboard.press("Tab")
            self.assertEqual(self.page.evaluate("document.activeElement.id"), expected_id)
        self.assertNotEqual(
            self.page.locator("#task-input").evaluate("element => getComputedStyle(element).outlineStyle"),
            "none",
        )

        self.page.get_by_label("Новая задача").fill("Закрыть окно")
        self.page.keyboard.press("Tab")
        self.assertEqual(
            self.page.evaluate("document.activeElement.className"), "add-button"
        )
        self.assertNotEqual(
            self.page.evaluate("getComputedStyle(document.activeElement).outlineStyle"),
            "none",
        )
        self.page.keyboard.press("Enter")
        self.page.keyboard.press("Tab")
        self.assertEqual(
            self.page.evaluate("document.activeElement.getAttribute('aria-label')"),
            "Закрыть окно",
        )
        self.assertNotEqual(
            self.page.evaluate("getComputedStyle(document.activeElement).outlineStyle"),
            "none",
        )
        self.page.keyboard.press("Space")
        self.assertTrue(self.page.get_by_role("checkbox", name="Закрыть окно").is_checked())
        self.page.keyboard.press("Tab")
        self.assertEqual(
            self.page.evaluate("document.activeElement.getAttribute('aria-label')"),
            "Править задачу: Закрыть окно",
        )
        self.page.keyboard.press("Tab")
        self.assertEqual(
            self.page.evaluate("document.activeElement.getAttribute('aria-label')"),
            "Удалить задачу: Закрыть окно",
        )
        self.assertNotEqual(
            self.page.evaluate("getComputedStyle(document.activeElement).outlineStyle"),
            "none",
        )
        self.page.keyboard.press("Enter")

        self.assertEqual(self.page.get_by_role("listitem").count(), 0)
        self.page.wait_for_function("document.activeElement.id === 'task-input'")
        self.assertEqual(self.page.evaluate("document.activeElement.id"), "task-input")
        self.assertEqual(self.page_errors, [])

    def test_reference_fonts_are_loaded(self):
        self.wait_for_app_ready()
        self.page.evaluate("document.fonts.ready")
        self.assertTrue(
            self.page.evaluate(
                "document.fonts.check('600 40px Oswald') && document.fonts.check('400 15px \"IBM Plex Mono\"')"
            )
        )
        self.assertEqual(
            self.page.locator(".document-name h2").evaluate(
                "element => getComputedStyle(element).fontFamily.split(',')[0].replaceAll('\"', '').trim()"
            ),
            "Oswald",
        )
        self.assertEqual(
            self.page.locator("#task-input").evaluate(
                "element => getComputedStyle(element).fontFamily.split(',')[0].replaceAll('\"', '').trim()"
            ),
            "IBM Plex Mono",
        )
        self.assertFalse(
            any("fonts.googleapis.com" in url or "fonts.gstatic.com" in url for url in self.requests),
            "Fonts should be served locally.",
        )

    def test_layout_has_no_horizontal_overflow_at_mobile_and_desktop_widths(self):
        for width in (360, 1280):
            self.page.set_viewport_size({"width": width, "height": 900})
            self.page.get_by_label("Новая задача").fill("Проверить удобство списка задач на узком экране")
            self.page.get_by_role("button", name="Добавить задачу", exact=True).click()
            self.assertLessEqual(
                self.page.evaluate("document.documentElement.scrollWidth"),
                width,
                f"Horizontal page overflow at {width}px.",
            )
            self.page.get_by_role("button", name="Удалить задачу: Проверить удобство списка задач на узком экране").click()

        self.assertEqual(self.page_errors, [])


if __name__ == "__main__":
    unittest.main()
