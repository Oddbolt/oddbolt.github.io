---
# the default layout is 'page'
icon: fas fa-mobile-screen
order: 1
---

{% for app in site.data.apps %}
{% include app-card.html id=app.id full=true %}
{% endfor %}
