import unittest

from host_screen import evaluate


class HostScreenTest(unittest.TestCase):
    def setUp(self):
        self.states = [dict(monotonic_ns=i*10**9, cpu_categories={'applications': 65},
                            load1=2, os='macOS', kernel='27', arch='arm64', disk_free=4*1024**3,
                            power='AC Power', thermal='No thermal warning level has been recorded\n'
                            'No performance warning level has been recorded') for i in range(30)]
        self.limits = dict(max_median_app_other=48.7, max_p90_app_other=97.4, max_median_load1=3.2168)

    def test_only_median_advisory(self):
        result = evaluate(self.states, self.limits)
        self.assertFalse(result['d10_pass'])
        self.assertTrue(result['feasibility_screen'])
        self.assertEqual(result['native_admission'], 'HOLD')

    def test_hard_stops(self):
        for override in (dict(power='battery'), dict(thermal='warning'), dict(load1=4),
                         dict(cpu_categories={'applications': 100}), dict(disk_free=0)):
            self.assertFalse(evaluate([dict(s, **override) for s in self.states],
                                      self.limits)['feasibility_screen'])

    def test_partial_or_duplicate(self):
        for states in (self.states[:-1], self.states[:-1]+[self.states[0]]):
            with self.assertRaises(ValueError):
                evaluate(states, self.limits)
