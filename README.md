# Web Apps

Full-stack applications built with Flask, mostly final-year and portfolio projects.

| App | What it does | Stack |
| --- | --- | --- |
| [car_rental_system](car_rental_system) | DriveEase: customers browse and book cars, admins manage the fleet, bookings and users | Flask, MySQL |
| [mental_health_support_system](mental_health_support_system) | MindSpace: mood tracker, journal, therapist directory, appointments, messaging and an admin panel | Flask, MySQL, SQLAlchemy, Bootstrap 5 |
| [network-monitor](network-monitor) | Hybrid cloud network monitoring: a local agent sends device metrics to a cloud dashboard with threshold alerts | Flask, PostgreSQL, psutil |
| [shuttle_tracker](shuttle_tracker) | Campus shuttle tracking with simulated GPS and arrival predictions | Flask, SQLite, Leaflet |

Each app has its own README with setup steps. Database settings are read from environment variables; copy the `.env.example` where one is provided.
