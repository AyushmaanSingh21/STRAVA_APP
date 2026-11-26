package store

import "testing"

// Regression: the old parser stopped at the '@' of the credentials and fell
// back to "test" for EVERY Atlas URI, ignoring the db in the path.
func TestDBNameFromURI(t *testing.T) {
	cases := map[string]string{
		"mongodb+srv://user:pw@cluster0.abc.mongodb.net/strava?retryWrites=true": "strava",
		"mongodb+srv://user:pw@cluster0.abc.mongodb.net/strava_test":             "strava_test",
		"mongodb+srv://user:pw@cluster0.abc.mongodb.net/?retryWrites=true":       "test",
		"mongodb+srv://user:pw@cluster0.abc.mongodb.net":                         "test",
		"mongodb+srv://user:p%40ss%2Fx@cluster0.abc.mongodb.net/app?w=majority":  "app",
		"mongodb://h1:27017,h2:27017/replDb?replicaSet=rs0":                      "replDb",
		"mongodb://localhost:27017/strava":                                       "strava",
		"mongodb://localhost:27017":                                              "test",
		"mongodb://localhost/?directConnection=true":                             "test",
	}
	for uri, want := range cases {
		if got := dbNameFromURI(uri); got != want {
			t.Errorf("dbNameFromURI(%q) = %q, want %q", uri, got, want)
		}
	}
}
