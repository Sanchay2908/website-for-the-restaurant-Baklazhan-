(function () {
    const IS_FILE = typeof location !== 'undefined' && location.protocol === 'file:';

    const LS_API_TOKEN = 'baklazhan_api_token';

    /** Меню при открытии файла напрямую (без server.py). Совпадает с seed в database.py. */
    const MENU_DISHES_STATIC = [
        {
            id: 1,
            name: 'Баклажан по-грузински',
            description: 'Запечённый баклажан с ореховым соусом сациви',
            price: 890,
            category: 'main',
            image_path: 'images/dish-baklazhan-satsivi.svg',
            ingredients: ['чеснок', 'грецкий орех', 'кинза', 'масло оливковое'],
        },
        {
            id: 2,
            name: 'Рататуй «Баклажан»',
            description: 'Классика Прованса с фирменным акцентом',
            price: 720,
            category: 'main',
            image_path: 'images/dish-ratatuy.svg',
            ingredients: ['помидоры', 'цукини', 'лук', 'тимьян', 'пармезан'],
        },
        {
            id: 3,
            name: 'Мусака',
            description: 'Слоёная запеканка с баклажаном и соусом бешамель',
            price: 950,
            category: 'main',
            image_path: 'images/dish-musaka.svg',
            ingredients: ['фарш говяжий', 'картофель', 'яйцо', 'молоко', 'мускат'],
        },
        {
            id: 4,
            name: 'Лимонад домашний',
            description: 'Свежая мята, лайм, газированная вода',
            price: 220,
            category: 'drink',
            image_path: 'images/drink-lemonade.svg',
            ingredients: ['мята', 'лайм', 'сахарный сироп'],
        },
        {
            id: 5,
            name: 'Морс ягодный',
            description: 'Смородина, малина, холодная вода',
            price: 180,
            category: 'drink',
            image_path: 'images/drink-mors.svg',
            ingredients: ['смородина', 'малина', 'сахар'],
        },
        {
            id: 6,
            name: 'Тирамису с баклажаном',
            description: 'Авторский десерт шефа (без овоща в подаче — только вкус)',
            price: 420,
            category: 'dessert',
            image_path: 'images/dessert-tiramisu.svg',
            ingredients: ['маскарпоне', 'кофе', 'какао', 'яйца'],
        },
        {
            id: 7,
            name: 'Сорбет лавандовый',
            description: 'Освежающий шарик с прованской лавандой',
            price: 290,
            category: 'dessert',
            image_path: 'images/dessert-sorbet.svg',
            ingredients: ['лаванда', 'сахар', 'лимон'],
        },
    ];

    const CHAT_WELCOME =
        'Привет! Добро пожаловать в чат поддержки ресторана «Баклажан» 🍆✨\n\n' +
        'Я — ваш бот-помощник. Готов помочь с:\n\n' +
        '📞 Заказом и доставкой\n\n' +
        '❓ Вопросами по меню\n\n' +
        '🕒 Бронированием стола\n\n' +
        '💬 Любыми другими темами (24/7)\n\n' +
        'Что вас интересует сегодня?';

    const CHAT_BOT_REPLY =
        'Спасибо за ваш вопрос! Сейчас переключаю вас на нашего специалиста — Иванова Ивана. ' +
        'Он поможет с деталями в течение 1-2 минут. Оставайтесь на линии! ☕';

    const CATEGORY_LABEL = {
        main: 'Основные блюда',
        drink: 'Напитки',
        dessert: 'Десерты',
    };

    let currentUser = null;
    let menuDishes = [];
    let cart = [];
    let selectedDish = null;

    const $ = (sel, root) => (root || document).querySelector(sel);
    const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

    function assetUrl(relPath) {
        if (!relPath) return '';
        if (IS_FILE) return relPath;
        return '/' + String(relPath).replace(/^\//, '');
    }

    /** Пустая строка = тот же origin (страница с http://127.0.0.1:5000/). Иначе полный URL API (для file://). */
    const API_BASE = (function () {
        const el = document.querySelector('meta[name="baklazhan-api"]');
        const v = el && el.getAttribute('content');
        const trimmed = (v || '').trim();
        if (trimmed) return trimmed.replace(/\/$/, '');
        if (IS_FILE) return 'http://127.0.0.1:5000';
        return '';
    })();

    function apiUrl(path) {
        const p = path.charAt(0) === '/' ? path : '/' + path;
        return API_BASE ? API_BASE + p : p;
    }

    function saveToken(t) {
        if (t) localStorage.setItem(LS_API_TOKEN, t);
    }

    function getToken() {
        return localStorage.getItem(LS_API_TOKEN) || '';
    }

    function clearToken() {
        localStorage.removeItem(LS_API_TOKEN);
    }

    function showNotification(message, type) {
        const el = $('#notification');
        el.textContent = message;
        el.className = 'notification ' + (type || 'success') + ' show';
        clearTimeout(showNotification._t);
        showNotification._t = setTimeout(function () {
            el.classList.remove('show');
        }, 3200);
    }

    async function api(path, options) {
        const opts = options || {};
        const url = apiUrl(path);
        const rel = path.indexOf('http') === 0 ? new URL(path).pathname : path;
        const headers = Object.assign({}, opts.headers || {});
        const tok = getToken();
        if (tok && !headers.Authorization && !headers.authorization) {
            headers.Authorization = 'Bearer ' + tok;
        }
        const useCookies = !API_BASE;
        const res = await fetch(url, {
            credentials: useCookies ? 'include' : 'omit',
            method: opts.method || 'GET',
            headers: headers,
            body: opts.body,
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        const text = await res.text();
        let data = {};
        if (text && (ct.includes('application/json') || text.trim().startsWith('{'))) {
            try {
                data = JSON.parse(text);
            } catch (e) {
                data = {};
            }
        }
        if (!res.ok) {
            if (res.status === 401) clearToken();
            const err = new Error((data && data.error) || res.statusText || 'Ошибка');
            err.status = res.status;
            err.body = data;
            throw err;
        }
        if (rel.indexOf('/api/') === 0 && data.ok !== true) {
            throw new Error(
                (data && data.error) ||
                    'Нет связи с API. Запустите в папке site: py server.py (порт 5000). Для страницы с диска в meta укажите тот же адрес, что и сервер.'
            );
        }
        return data;
    }

    async function refreshUser() {
        try {
            const data = await api('/api/me');
            currentUser = data.user;
        } catch (e) {
            currentUser = null;
        }
        updateAuthUi();
        return currentUser;
    }

    function updateAuthUi() {
        const label = $('#auth-label');
        const hint = $('#menu-guest-hint');
        if (currentUser) {
            label.textContent = currentUser.name;
            if (hint) hint.classList.add('hidden');
        } else {
            label.textContent = 'Войти';
            if (hint) hint.classList.remove('hidden');
        }
        renderCartSection();
    }

    function openModal(id) {
        const m = $(id);
        if (m) {
            m.classList.add('open');
            m.setAttribute('aria-hidden', 'false');
        }
    }

    function closeModals() {
        $$('.modal.open').forEach(function (m) {
            m.classList.remove('open');
            m.setAttribute('aria-hidden', 'true');
        });
    }

    function setSection(name) {
        $$('.section').forEach(function (s) {
            s.classList.toggle('active', s.id === name + '-section');
        });
        $$('.nav-link[data-section]').forEach(function (b) {
            b.classList.toggle('active', b.dataset.section === name);
        });
    }

    function groupByCategory(dishes) {
        const order = ['main', 'drink', 'dessert'];
        const map = {};
        dishes.forEach(function (d) {
            if (!map[d.category]) map[d.category] = [];
            map[d.category].push(d);
        });
        return order
            .filter(function (c) {
                return map[c] && map[c].length;
            })
            .map(function (c) {
                return { category: c, items: map[c] };
            });
    }

    function renderMenu() {
        const grid = $('#menu-grid');
        if (!grid) return;
        grid.innerHTML = '';
        groupByCategory(menuDishes).forEach(function (grp) {
            const h = document.createElement('h2');
            h.className = 'menu-category';
            h.textContent = CATEGORY_LABEL[grp.category] || grp.category;
            grid.appendChild(h);
            grp.items.forEach(function (d) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'menu-card';
                btn.dataset.dishId = String(d.id);
                const img = document.createElement('img');
                img.src = assetUrl(d.image_path);
                img.alt = d.name;
                const body = document.createElement('div');
                body.className = 'menu-card-body';
                body.innerHTML = '<h3></h3><p></p><div class="menu-card-price"></div>';
                body.querySelector('h3').textContent = d.name;
                body.querySelector('p').textContent = d.description || '';
                body.querySelector('.menu-card-price').textContent = formatPrice(d.price);
                btn.appendChild(img);
                btn.appendChild(body);
                btn.addEventListener('click', function () {
                    openDishModal(d);
                });
                grid.appendChild(btn);
            });
        });
    }

    function formatPrice(n) {
        return Math.round(Number(n)) + ' ₽';
    }

    function openDishModal(dish) {
        selectedDish = dish;
        $('#dish-modal-title').textContent = dish.name;
        $('#dish-modal-desc').textContent = dish.description || '';
        $('#dish-modal-price').textContent = formatPrice(dish.price);
        $('#dish-modal-img').src = assetUrl(dish.image_path);
        $('#dish-modal-img').alt = dish.name;

        const ingBlock = $('#dish-ingredients-block');
        const ingList = $('#dish-ingredients-list');
        ingList.innerHTML = '';
        const logged = !!currentUser;
        if (dish.ingredients && dish.ingredients.length) {
            ingBlock.classList.remove('hidden');
            dish.ingredients.forEach(function (ing, idx) {
                const id = 'ing-' + dish.id + '-' + idx;
                const label = document.createElement('label');
                if (logged) {
                    label.innerHTML =
                        '<input type="checkbox" value="' +
                        escapeAttr(ing) +
                        '" id="' +
                        id +
                        '"> <span>' +
                        escapeHtml(ing) +
                        '</span>';
                } else {
                    label.innerHTML =
                        '<span>' +
                        escapeHtml(ing) +
                        '</span> <em style="color:#9ca3af">(войдите, чтобы убрать)</em>';
                }
                ingList.appendChild(label);
            });
        } else {
            ingBlock.classList.add('hidden');
        }

        const addBtn = $('#dish-add-cart');
        if (logged) {
            addBtn.classList.remove('hidden');
        } else {
            addBtn.classList.add('hidden');
        }

        renderRecommendations(dish);
        openModal('#dish-modal');
    }

    function escapeHtml(s) {
        const d = document.createElement('div');
        d.textContent = s;
        return d.innerHTML;
    }

    function escapeAttr(s) {
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;');
    }

    function renderRecommendations(current) {
        const recoList = $('#dish-reco-list');
        recoList.innerHTML = '';
        const others = menuDishes.filter(function (d) {
            return d.id !== current.id;
        });
        const drinks = others.filter(function (d) {
            return d.category === 'drink';
        });
        const desserts = others.filter(function (d) {
            return d.category === 'dessert';
        });
        const mains = others.filter(function (d) {
            return d.category === 'main';
        });
        const pick = []
            .concat(drinks.slice(0, 3))
            .concat(desserts.slice(0, 2))
            .concat(mains.slice(0, 2));
        const seen = {};
        pick.forEach(function (d) {
            if (seen[d.id]) return;
            seen[d.id] = true;
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'reco-chip';
            chip.textContent = d.name + ' · ' + formatPrice(d.price);
            chip.addEventListener('click', function () {
                openDishModal(d);
            });
            recoList.appendChild(chip);
        });
    }

    function getRemovedForModal() {
        return $$('#dish-ingredients-list input[type="checkbox"]:checked').map(function (cb) {
            return cb.value;
        });
    }

    function addToCartFromModal() {
        if (!selectedDish || !currentUser) return;
        const removed = getRemovedForModal();
        cart.push({
            dish_id: selectedDish.id,
            name: selectedDish.name,
            price: selectedDish.price,
            removed_ingredients: removed,
        });
        closeModals();
        showNotification('Добавлено в корзину', 'success');
        renderCartSection();
    }

    function renderCartSection() {
        const locked = $('#cart-locked');
        const content = $('#cart-content');
        const lines = $('#cart-lines');
        if (!locked || !content || !lines) return;
        if (!currentUser) {
            locked.classList.remove('hidden');
            content.classList.add('hidden');
            return;
        }
        locked.classList.add('hidden');
        content.classList.remove('hidden');
        lines.innerHTML = '';
        if (!cart.length) {
            const li = document.createElement('li');
            li.className = 'cart-line';
            li.innerHTML = '<span>Корзина пуста. Перейдите в «Меню».</span>';
            lines.appendChild(li);
        } else {
            cart.forEach(function (item, index) {
                const li = document.createElement('li');
                li.className = 'cart-line';
                const left = document.createElement('div');
                left.innerHTML =
                    '<strong>' +
                    escapeHtml(item.name) +
                    '</strong>' +
                    (item.removed_ingredients && item.removed_ingredients.length
                        ? '<div class="cart-line-meta">Без: ' +
                          escapeHtml(item.removed_ingredients.join(', ')) +
                          '</div>'
                        : '');
                const right = document.createElement('div');
                right.style.textAlign = 'right';
                right.innerHTML =
                    '<div>' +
                    formatPrice(item.price) +
                    '</div><button type="button" class="cart-line-remove" data-idx="' +
                    index +
                    '">Удалить</button>';
                li.appendChild(left);
                li.appendChild(right);
                lines.appendChild(li);
            });
        }
        const total = cart.reduce(function (s, i) {
            return s + Number(i.price);
        }, 0);
        $('#cart-total').textContent = String(Math.round(total));
        lines.querySelectorAll('.cart-line-remove').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const idx = parseInt(btn.dataset.idx, 10);
                cart.splice(idx, 1);
                renderCartSection();
            });
        });
    }

    function appendChatMessage(text, who) {
        const box = $('#chat-messages');
        const div = document.createElement('div');
        div.className = 'chat-msg ' + (who === 'user' ? 'user' : 'bot');
        div.textContent = text;
        box.appendChild(div);
        box.scrollTop = box.scrollHeight;
    }

    function initChat() {
        appendChatMessage(CHAT_WELCOME, 'bot');
        const toggle = $('#chat-toggle');
        const win = $('#chat-window');
        const form = $('#chat-form');
        const input = $('#chat-input');
        const clos = $('#chat-close');
        toggle.addEventListener('click', function () {
            const nowHidden = win.classList.toggle('hidden');
            toggle.setAttribute('aria-expanded', nowHidden ? 'false' : 'true');
        });
        if (clos) {
            clos.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                win.classList.add('hidden');
                toggle.setAttribute('aria-expanded', 'false');
            });
        }
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            const t = (input.value || '').trim();
            if (!t) return;
            appendChatMessage(t, 'user');
            input.value = '';
            setTimeout(function () {
                appendChatMessage(CHAT_BOT_REPLY, 'bot');
            }, 400);
        });
    }

    function doLogout() {
        clearToken();
        return api('/api/logout', { method: 'POST' })
            .catch(function () {})
            .then(function () {
                currentUser = null;
                cart = [];
                updateAuthUi();
                renderMenu();
                showNotification('Вы вышли из аккаунта', 'success');
            });
    }

    document.addEventListener('DOMContentLoaded', function () {
        if (IS_FILE) {
            const banner = $('#file-mode-banner');
            if (banner) banner.classList.remove('hidden');
        }

        $$('.nav-link[data-section]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                setSection(btn.dataset.section);
            });
        });

        $('#auth-toggle').addEventListener('click', function () {
            if (currentUser) {
                doLogout().catch(function () {
                    showNotification('Не удалось выйти', 'error');
                });
            } else {
                openModal('#auth-modal');
            }
        });

        $$('[data-close-modal]').forEach(function (el) {
            el.addEventListener('click', closeModals);
        });

        $$('.tab-btn').forEach(function (tab) {
            tab.addEventListener('click', function () {
                const name = tab.dataset.tab;
                $$('.tab-btn').forEach(function (t) {
                    t.classList.toggle('active', t === tab);
                });
                $$('.auth-form').forEach(function (f) {
                    f.classList.toggle('active', f.id === name + '-form');
                });
            });
        });

        $('#login-form').addEventListener('submit', function (e) {
            e.preventDefault();
            const email = $('#login-email').value.trim();
            const password = $('#login-password').value;
            api('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: email, password: password }),
            })
                .then(function (data) {
                    if (data.token) saveToken(data.token);
                    currentUser = data.user;
                    updateAuthUi();
                    closeModals();
                    $('#login-form').reset();
                    showNotification('Добро пожаловать, ' + currentUser.name + '!', 'success');
                })
                .catch(function (err) {
                    showNotification(err.message || 'Ошибка входа', 'error');
                });
        });

        $('#register-form').addEventListener('submit', function (e) {
            e.preventDefault();
            const name = $('#reg-name').value.trim();
            const email = $('#reg-email').value.trim();
            const password = $('#reg-password').value;
            if (password.length < 6) {
                showNotification('Пароль не короче 6 символов', 'error');
                return;
            }
            api('/api/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: name, email: email, password: password }),
            })
                .then(function (data) {
                    if (data.token) saveToken(data.token);
                    currentUser = data.user;
                    updateAuthUi();
                    closeModals();
                    $('#register-form').reset();
                    showNotification('Аккаунт создан и записан в restaurant.db. Добро пожаловать!', 'success');
                })
                .catch(function (err) {
                    showNotification(err.message || 'Ошибка регистрации', 'error');
                });
        });

        $('#dish-add-cart').addEventListener('click', addToCartFromModal);

        $('#checkout-btn').addEventListener('click', function () {
            if (!currentUser || !cart.length) {
                showNotification('Добавьте блюда в корзину', 'error');
                return;
            }
            const payment = ($('input[name="payment"]:checked') || {}).value;
            if (payment !== 'card' && payment !== 'cash') {
                showNotification('Выберите способ оплаты', 'error');
                return;
            }
            const items = cart.map(function (c) {
                return { dish_id: c.dish_id, removed_ingredients: c.removed_ingredients || [] };
            });
            api('/api/order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ payment_method: payment, items: items }),
            })
                .then(function (data) {
                    cart = [];
                    renderCartSection();
                    showNotification(
                        'Заказ №' + data.order_id + ' записан в БД. Сумма ' + Math.round(data.total) + ' ₽',
                        'success'
                    );
                })
                .catch(function (err) {
                    showNotification(err.message || 'Ошибка заказа', 'error');
                });
        });

        initChat();

        refreshUser()
            .catch(function () {})
            .then(function () {
                return api('/api/menu');
            })
            .then(function (data) {
                menuDishes = data.dishes || [];
                renderMenu();
                renderCartSection();
            })
            .catch(function () {
                menuDishes = MENU_DISHES_STATIC.slice();
                renderMenu();
                renderCartSection();
                showNotification(
                    'Сервер недоступен. Запустите: py server.py — меню с диска без API не совпадёт с БД.',
                    'error'
                );
            });
    });
})();
